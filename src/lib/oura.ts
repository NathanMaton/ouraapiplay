import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptJson, encryptJson } from './crypto';

const OURA_API_BASE = 'https://api.ouraring.com/v2/usercollection';
const OURA_TOKEN_URL = 'https://api.ouraring.com/oauth/token';

export interface OuraCredentials {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  auth_type: 'pat' | 'oauth2';
}

export function ouraTokenErrorMessage(status: number): string {
  if (status === 401 || status === 403) {
    return 'Oura rejected that token: it is invalid, expired, or revoked. Create a new Personal Access Token in Oura Cloud and paste it again.';
  }
  if (status === 429) return 'Oura is rate limiting requests right now. Wait a minute and try again.';
  return `Could not verify the token with Oura (HTTP ${status}). Try again in a minute.`;
}

export async function verifyOuraToken(accessToken: string): Promise<{ id: string; email?: string }> {
  const res = await fetch(`${OURA_API_BASE}/personal_info`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(ouraTokenErrorMessage(res.status));
  }
  const data = (await res.json()) as { id?: string; email?: string };
  return { id: data.id || 'oura-user', email: data.email };
}

async function maybeRefreshOuraToken(
  admin: SupabaseClient,
  sourceId: string,
  userId: string,
  creds: OuraCredentials
): Promise<OuraCredentials> {
  if (
    creds.auth_type !== 'oauth2' ||
    !creds.refresh_token ||
    !creds.expires_at ||
    Date.now() < creds.expires_at - 60_000
  ) {
    return creds;
  }
  const clientId = process.env.OURA_CLIENT_ID;
  const clientSecret = process.env.OURA_CLIENT_SECRET;
  if (!clientId || !clientSecret) return creds;

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
  });
  const res = await fetch(OURA_TOKEN_URL, {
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
  const updated: OuraCredentials = {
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

async function fetchOuraCollection(
  token: string,
  collection: string,
  startDate: string,
  endDate: string
): Promise<Array<Record<string, unknown>>> {
  const url = `${OURA_API_BASE}/${collection}?start_date=${startDate}&end_date=${endDate}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    // Some collections (e.g. daily_stress) may return 403/404 depending on ring generation/plan
    if (res.status === 404 || res.status === 403) return [];
    const txt = await res.text().catch(() => '');
    throw new Error(`Oura ${collection} failed (${res.status}): ${txt.slice(0, 140)}`);
  }
  const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
  return json.data || [];
}

export async function syncOuraForUser(
  admin: SupabaseClient,
  userId: string,
  days = 30
): Promise<{ syncedCount: number; startDate: string; endDate: string }> {
  const { data: source, error: srcErr } = await admin
    .from('hl_sources')
    .select('id, status')
    .eq('user_id', userId)
    .eq('provider', 'oura')
    .single();
  if (srcErr || !source) {
    throw new Error('Oura is not connected yet.');
  }

  const { data: credRow, error: credErr } = await admin
    .from('hl_source_credentials')
    .select('credentials_enc')
    .eq('source_id', source.id)
    .single();
  if (credErr || !credRow) {
    throw new Error('Missing Oura credentials.');
  }

  let creds = decryptJson<OuraCredentials>(credRow.credentials_enc);
  creds = await maybeRefreshOuraToken(admin, source.id, userId, creds);

  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);

  const [readiness, dailySleep, dailyActivity, sleepSessions] = await Promise.all([
    fetchOuraCollection(creds.access_token, 'daily_readiness', startDate, endDate),
    fetchOuraCollection(creds.access_token, 'daily_sleep', startDate, endDate),
    fetchOuraCollection(creds.access_token, 'daily_activity', startDate, endDate),
    fetchOuraCollection(creds.access_token, 'sleep', startDate, endDate),
  ]);

  const obs: Array<Record<string, unknown>> = [];

  for (const r of readiness) {
    const day = String(r.day || '');
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    if (typeof r.score === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'recovery',
        metric_key: 'readiness_score',
        recorded_date: day,
        observed_at: ts,
        value_num: r.score,
        unit: 'score',
        external_id: String(r.id || day),
        metadata: {
          temperature_deviation: r.temperature_deviation ?? null,
          contributors: r.contributors ?? null,
        },
      });
    }
  }

  for (const s of dailySleep) {
    const day = String(s.day || '');
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    if (typeof s.score === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'sleep',
        metric_key: 'sleep_score',
        recorded_date: day,
        observed_at: ts,
        value_num: s.score,
        unit: 'score',
        external_id: String(s.id || day),
        metadata: { contributors: s.contributors ?? null },
      });
    }
  }

  for (const a of dailyActivity) {
    const day = String(a.day || '');
    if (!day) continue;
    const ts = `${day}T08:00:00.000Z`;
    if (typeof a.score === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'activity',
        metric_key: 'activity_score',
        recorded_date: day,
        observed_at: ts,
        value_num: a.score,
        unit: 'score',
        external_id: String(a.id || day),
        metadata: { steps: a.steps ?? null, active_calories: a.active_calories ?? null },
      });
    }
  }

  // Pick longest sleep session per day for HRV, RHR, and total sleep duration
  const bestSleepByDay = new Map<string, Record<string, unknown>>();
  for (const sl of sleepSessions) {
    const day = String(sl.day || '');
    if (!day) continue;
    const dur = Number(sl.total_sleep_duration || 0);
    const prev = bestSleepByDay.get(day);
    if (!prev || dur > Number(prev.total_sleep_duration || 0)) {
      bestSleepByDay.set(day, sl);
    }
  }

  for (const [day, sl] of bestSleepByDay.entries()) {
    const ts = `${day}T08:00:00.000Z`;
    if (typeof sl.average_hrv === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'biometric',
        metric_key: 'hrv_ms',
        recorded_date: day,
        observed_at: ts,
        value_num: sl.average_hrv,
        unit: 'ms',
        external_id: String(sl.id || day),
        metadata: { type: sl.type ?? null },
      });
    }
    if (typeof sl.lowest_heart_rate === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'biometric',
        metric_key: 'resting_hr_bpm',
        recorded_date: day,
        observed_at: ts,
        value_num: sl.lowest_heart_rate,
        unit: 'bpm',
        external_id: String(sl.id || day),
        metadata: {},
      });
    }
    if (typeof sl.total_sleep_duration === 'number') {
      obs.push({
        user_id: userId,
        source_id: source.id,
        provider: 'oura',
        domain: 'sleep',
        metric_key: 'sleep_duration_min',
        recorded_date: day,
        observed_at: ts,
        value_num: Math.round(sl.total_sleep_duration / 60),
        unit: 'min',
        external_id: String(sl.id || day),
        metadata: {
          efficiency: sl.efficiency ?? null,
          deep_min: typeof sl.deep_sleep_duration === 'number' ? Math.round(sl.deep_sleep_duration / 60) : null,
          rem_min: typeof sl.rem_sleep_duration === 'number' ? Math.round(sl.rem_sleep_duration / 60) : null,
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

  return { syncedCount: obs.length, startDate, endDate };
}
