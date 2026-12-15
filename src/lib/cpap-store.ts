import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptJson, encryptJson } from './crypto';
import { cpapNightsToObservations, type CpapImportResult } from './cpap';
import { fetchMyAirNights, type MyAirCredentials } from './myair';

export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallback;
}

// Upserts the CPAP source (keeping any existing config such as myAir sync) and its nightly observations.
export async function saveCpapNights(
  admin: SupabaseClient,
  userId: string,
  parsed: CpapImportResult,
  opts: { config?: Record<string, unknown>; authType?: string } = {}
): Promise<{ sourceId: string; importedCount: number }> {
  const now = new Date().toISOString();
  const { data: existing } = await admin
    .from('hl_sources')
    .select('config, auth_type, status')
    .eq('user_id', userId)
    .eq('provider', 'cpap')
    .maybeSingle();
  // Disconnect deletes the myAir credentials, so a later upload must not bring the sync flag back.
  const wasConnected = existing ? existing.status !== 'disconnected' : false;
  const priorConfig: Record<string, unknown> = { ...(existing?.config ?? {}) };
  if (!wasConnected) delete priorConfig.myair_sync;
  const { data: source, error: sourceErr } = await admin
    .from('hl_sources')
    .upsert(
      {
        user_id: userId,
        provider: 'cpap',
        category: 'sleep_therapy',
        display_name: 'ResMed CPAP',
        status: 'connected',
        auth_type: opts.authType ?? (wasConnected ? existing?.auth_type : null) ?? 'import',
        config: { ...priorConfig, brand: 'ResMed', last_import_format: parsed.format, ...opts.config },
        last_synced_at: now,
        last_error: null,
        updated_at: now,
      },
      { onConflict: 'user_id,provider' }
    )
    .select('id')
    .single();
  if (sourceErr || !source) throw sourceErr ?? new Error('Failed to save CPAP source');

  const rows = cpapNightsToObservations(parsed, userId, source.id);

  if (rows.length > 0) {
    // Real nights replace the demo CPAP rows entirely, so demo-only metrics (e.g. pressure) never mix in.
    const { error: clearErr } = await admin
      .from('hl_observations')
      .delete()
      .eq('user_id', userId)
      .eq('provider', 'cpap')
      .eq('metadata->>sample', 'true');
    if (clearErr) throw clearErr;

    const { error: upsertErr } = await admin
      .from('hl_observations')
      .upsert(rows, { onConflict: 'user_id,provider,metric_key,observed_at' });
    if (upsertErr) {
      await admin
        .from('hl_sources')
        .update({ status: 'error', last_error: errorMessage(upsertErr, 'CPAP import failed') })
        .eq('id', source.id);
      throw upsertErr;
    }
  }
  return { sourceId: source.id, importedCount: rows.length };
}

export async function connectMyAir(
  admin: SupabaseClient,
  userId: string,
  creds: MyAirCredentials,
  days = 365
) {
  const parsed = await fetchMyAirNights(creds, days);
  const { sourceId, importedCount } = await saveCpapNights(admin, userId, parsed, {
    authType: 'password',
    config: { myair_sync: true, myair_email: creds.email },
  });
  const { error: credErr } = await admin.from('hl_source_credentials').upsert({
    source_id: sourceId,
    user_id: userId,
    credentials_enc: encryptJson({ email: creds.email, password: creds.password, auth_type: 'myair_password' }),
    expires_at: null,
    updated_at: new Date().toISOString(),
  });
  if (credErr) throw credErr;
  return summarize(parsed, importedCount);
}

export async function syncMyAirForUser(admin: SupabaseClient, userId: string, days = 30) {
  const { data: source } = await admin
    .from('hl_sources')
    .select('id, config')
    .eq('user_id', userId)
    .eq('provider', 'cpap')
    .maybeSingle();
  if (!source) throw new Error('myAir is not connected yet.');
  const { data: credRow } = await admin
    .from('hl_source_credentials')
    .select('credentials_enc')
    .eq('source_id', source.id)
    .maybeSingle();
  if (!credRow) throw new Error('myAir is not connected yet. Sign in with your myAir login first.');
  const creds = decryptJson<MyAirCredentials>(credRow.credentials_enc);
  try {
    const parsed = await fetchMyAirNights(creds, days);
    const { importedCount } = await saveCpapNights(admin, userId, parsed);
    return summarize(parsed, importedCount);
  } catch (err) {
    await admin
      .from('hl_sources')
      .update({ last_error: errorMessage(err, 'myAir sync failed'), updated_at: new Date().toISOString() })
      .eq('id', source.id);
    throw err;
  }
}

function summarize(parsed: CpapImportResult, importedCount: number) {
  const nights = parsed.nights;
  return {
    importedNights: nights.length,
    importedCount,
    firstNight: nights[0]?.nightOf ?? null,
    lastNight: nights[nights.length - 1]?.nightOf ?? null,
  };
}
