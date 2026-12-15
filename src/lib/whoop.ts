import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptJson, encryptJson } from './crypto';

const WHOOP_API_V2 = 'https://api.prod.whoop.com/developer/v2';
const WHOOP_TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';

export interface WhoopCredentials {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  auth_type: 'oauth2' | 'token';
}

export async function verifyWhoopToken(
  accessToken: string
): Promise<{ user_id: string; name?: string; email?: string }> {
  const res = await fetch(`${WHOOP_API_V2}/user/profile/basic`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Whoop token verification failed (${res.status}): ${txt.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    user_id?: number | string;
    first_name?: string;
    last_name?: string;
    email?: string;
  };
  return {
    user_id: String(data.user_id ?? 'whoop-user'),
    name: [data.first_name, data.last_name].filter(Boolean).join(' ') || undefined,
    email: data.email,
  };
}

async function maybeRefreshWhoopToken(
  admin: SupabaseClient,
  sourceId: string,
  userId: string,
  creds: WhoopCredentials
): Promise<WhoopCredentials> {
  if (
    !creds.refresh_token ||
    !creds.expires_at ||
    Date.now() < creds.expires_at - 60_000
  ) {
    return creds;
  }
  const clientId = process.env.WHOOP_CLIENT_ID;
  const clientSecret = process.env.WHOOP_CLIENT_SECRET;
  if (!clientId || !clientSecret) return creds;

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'offline',
  });
  const res = await fetch(WHOOP_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return creds;
  const tok = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const updated: WhoopCredentials = {
    access_token: tok.access_token,
    refresh_token: tok.refresh_token || creds.refresh_token,
    expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined,
    auth_type: 'oauth2',
  };
  await admin.from('hl_source_credentials').upsert({
    source_id: sourceId,
    user_id: userId,
    credentials_enc: encryptJson(updated as unknown as Record<string, unknown>),
    expires_at: updated.expires_at ? new Date(updated.expires_at).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  return updated;
}

async function fetchWhoopRecords(
  token: string,
  path: string,
  startIso: string,
  endIso: string
): Promise<Array<Record<string, unknown>>> {
  const records: Array<Record<string, unknown>> = [];
  let nextToken: string | undefined;

  for (let page = 0; page < 4; page++) {
    const params = new URLSearchParams({
      start: startIso,
      end: endIso,
      limit: '25',
    });
    if (nextToken) params.set('nextToken', nextToken);

    const res = await fetch(`${WHOOP_API_V2}/${path}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 404) break;
      const txt = await res.text().catch(() => '');
      throw new Error(`Whoop ${path} failed (${res.status}): ${txt.slice(0, 140)}`);
    }
    const json = (await res.json()) as {
      records?: Array<Record<string, unknown>>;
      next_token?: string | null;
    };
    if (Array.isArray(json.records)) {
      records.push(...json.records);
    }
    if (!json.next_token) break;
    nextToken = json.next_token;
  }

  return records;
}

export async function syncWhoopForUser(
  admin: SupabaseClient,
  userId: string,
  days = 30
): Promise<{ syncedCount: number; startDate: string; endDate: string }> {
  const { data: source, error: srcErr } = await admin
    .from('hl_sources')
    .select('id, status')
    .eq('user_id', userId)
    .eq('provider', 'whoop')
    .single();
  if (srcErr || !source) {
    throw new Error('Whoop is not connected yet.');
  }

  const { data: credRow, error: credErr } = await admin
    .from('hl_source_credentials')
    .select('credentials_enc')
    .eq('source_id', source.id)
    .single();
  if (credErr || !credRow) {
    throw new Error('Missing Whoop credentials.');
  }

  let creds = decryptJson<WhoopCredentials>(credRow.credentials_enc);
  creds = await maybeRefreshWhoopToken(admin, source.id, userId, creds);

  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const [recoveries, sleeps, cycles] = await Promise.all([
    fetchWhoopRecords(creds.access_token, 'recovery', startIso, endIso),
    fetchWhoopRecords(creds.access_token, 'activity/sleep', startIso, endIso),
    fetchWhoopRecords(creds.access_token, 'cycle', startIso, endIso),
  ]);

  const obs: Array<Record<string, unknown>> = [];

  for (const r of recoveries) {
    const score = r.score as Record<string, unknown> | undefined;
    if (!score || r.score_state !== 'SCORED') continue;
    const rawTs = String(r.created_at || r.updated_at || '');
    const day = rawTs.slice(0, 10);
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    if (typeof score.recovery_score === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'recovery',
        metric_key: 'recovery_score',
        recorded_date: day,
        observed_at: ts,
        value_num: score.recovery_score,
        unit: '%',
        external_id: String(r.cycle_id ?? day),
        metadata: {
          spo2_percentage: score.spo2_percentage ?? null,
          skin_temp_celsius: score.skin_temp_celsius ?? null,
        },
      });
    }
    if (typeof score.hrv_rmssd_milli === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'biometric',
        metric_key: 'hrv_ms',
        recorded_date: day,
        observed_at: ts,
        value_num: Math.round(score.hrv_rmssd_milli * 10) / 10,
        unit: 'ms',
        external_id: String(r.cycle_id ?? day),
        metadata: {},
      });
    }
    if (typeof score.resting_heart_rate === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'biometric',
        metric_key: 'resting_hr_bpm',
        recorded_date: day,
        observed_at: ts,
        value_num: score.resting_heart_rate,
        unit: 'bpm',
        external_id: String(r.cycle_id ?? day),
        metadata: {},
      });
    }
  }

  for (const s of sleeps) {
    if (s.nap === true || s.score_state !== 'SCORED') continue;
    const score = s.score as Record<string, unknown> | undefined;
    if (!score) continue;
    const rawTs = String(s.end || s.start || '');
    const day = rawTs.slice(0, 10);
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    const stages = score.stage_summary as Record<string, unknown> | undefined;
    const asleepMilli =
      stages &&
      typeof stages.total_light_sleep_time_milli === 'number' &&
      typeof stages.total_slow_wave_sleep_time_milli === 'number' &&
      typeof stages.total_rem_sleep_time_milli === 'number'
        ? stages.total_light_sleep_time_milli +
          stages.total_slow_wave_sleep_time_milli +
          stages.total_rem_sleep_time_milli
        : null;
    if (asleepMilli !== null) {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'sleep',
        metric_key: 'sleep_duration_min',
        recorded_date: day,
        observed_at: ts,
        value_num: Math.round(asleepMilli / 60000),
        unit: 'min',
        external_id: String(s.id ?? day),
        metadata: {
          respiratory_rate: score.respiratory_rate ?? null,
          sleep_efficiency_percentage: score.sleep_efficiency_percentage ?? null,
        },
      });
    }
    if (typeof score.sleep_performance_percentage === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'sleep',
        metric_key: 'sleep_performance_pct',
        recorded_date: day,
        observed_at: ts,
        value_num: score.sleep_performance_percentage,
        unit: '%',
        external_id: String(s.id ?? day),
        metadata: {},
      });
    }
  }

  for (const c of cycles) {
    const score = c.score as Record<string, unknown> | undefined;
    if (!score || c.score_state !== 'SCORED') continue;
    const rawTs = String(c.start || '');
    const day = rawTs.slice(0, 10);
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    if (typeof score.strain === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'whoop',
        domain: 'strain',
        metric_key: 'strain_score',
        recorded_date: day,
        observed_at: ts,
        value_num: Math.round(score.strain * 10) / 10,
        unit: 'strain',
        external_id: String(c.id ?? day),
        metadata: {
          average_heart_rate: score.average_heart_rate ?? null,
          max_heart_rate: score.max_heart_rate ?? null,
          kilojoule: score.kilojoule ?? null,
        },
      });
    }
  }

  if (obs.length > 0) {
    const { error: upsertErr } = await admin
      .from('hl_observations')
      .upsert(obs, { onConflict: 'user_id,provider,metric_key,observed_at' });
    if (upsertErr) throw upsertErr;
  }

  await admin
    .from('hl_sources')
    .update({
      status: 'connected',
      last_synced_at: new Date().toISOString(),
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', source.id);

  return {
    syncedCount: obs.length,
    startDate: startIso.slice(0, 10),
    endDate: endIso.slice(0, 10),
  };
}

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

/**
 * The Whoop app shows a cycle (which starts at sleep onset) on the day you wake up.
 * Use the wake onset date; without one, an evening cycle start belongs to the next day.
 */
function whoopCycleDay(cycleStart: string, wakeOnset: string | undefined): string | null {
  const datePart = /^(\d{4}-\d{2}-\d{2})[ T](\d{2})/;
  const wake = wakeOnset?.match(datePart);
  if (wake) return wake[1];
  const start = cycleStart.match(datePart);
  if (!start) return /^\d{4}-\d{2}-\d{2}$/.test(cycleStart) ? cycleStart : null;
  if (Number(start[2]) < 12) return start[1];
  const next = new Date(`${start[1]}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * Parse a Whoop physiological_cycles.csv export into normalized hl_observations rows.
 */
export function parseWhoopCsvExport(
  csvText: string,
  userId: string,
  sourceId: string | null
): Array<Record<string, unknown>> {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = (needle: string) => headers.findIndex((h) => h.includes(needle));

  const dateIdx = idx('cycle start');
  const wakeIdx = idx('wake onset');
  const recIdx = idx('recovery score');
  const rhrIdx = idx('resting heart rate');
  const hrvIdx = idx('heart rate variability');
  const strainIdx = idx('day strain');
  const asleepIdx = idx('asleep duration');
  const perfIdx = idx('sleep performance');

  if (dateIdx < 0) return [];

  const byKey = new Map<string, Record<string, unknown>>();
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const day = whoopCycleDay(cols[dateIdx] || '', wakeIdx >= 0 ? cols[wakeIdx] : undefined);
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;

    const addNum = (colIndex: number, domain: string, metricKey: string, unit: string) => {
      if (colIndex < 0) return;
      const raw = cols[colIndex];
      if (raw === undefined || raw === '') return;
      const val = Number(raw);
      if (!Number.isFinite(val)) return;
      const key = `${metricKey}|${ts}`;
      if (byKey.has(key)) return;
      byKey.set(key, {
        user_id: userId,
        source_id: sourceId,
        provider: 'whoop',
        domain,
        metric_key: metricKey,
        recorded_date: day,
        observed_at: ts,
        value_num: val,
        unit,
        metadata: { imported_via: 'csv' },
      });
    };

    addNum(recIdx, 'recovery', 'recovery_score', '%');
    addNum(rhrIdx, 'biometric', 'resting_hr_bpm', 'bpm');
    addNum(hrvIdx, 'biometric', 'hrv_ms', 'ms');
    addNum(strainIdx, 'strain', 'strain_score', 'strain');
    addNum(asleepIdx, 'sleep', 'sleep_duration_min', 'min');
    addNum(perfIdx, 'sleep', 'sleep_performance_pct', '%');
  }

  return Array.from(byKey.values());
}
