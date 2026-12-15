import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { CPAP_FORMAT_LABELS, cpapNightsToObservations, parseCpapFile } from '@/lib/cpap';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallback;
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { text?: string; base64?: string; fileName?: string };
    if (typeof body.text !== 'string' && !body.base64) {
      return NextResponse.json({ error: 'A CPAP file is required' }, { status: 400 });
    }

    let parsed;
    try {
      parsed = parseCpapFile(
        body.base64 ? { bytes: new Uint8Array(Buffer.from(body.base64, 'base64')) } : { text: body.text }
      );
    } catch (err) {
      return NextResponse.json({ error: errorMessage(err, 'Unrecognized CPAP file') }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const now = new Date().toISOString();
    const { data: source, error: sourceErr } = await admin
      .from('hl_sources')
      .upsert(
        {
          user_id: user.id,
          provider: 'cpap',
          category: 'sleep_therapy',
          display_name: 'ResMed CPAP',
          status: 'connected',
          auth_type: 'import',
          config: { brand: 'ResMed', last_import_format: parsed.format, last_import_file: body.fileName ?? null },
          last_synced_at: now,
          last_error: null,
          updated_at: now,
        },
        { onConflict: 'user_id,provider' }
      )
      .select('id')
      .single();
    if (sourceErr) throw sourceErr;

    const rows = cpapNightsToObservations(parsed, user.id, source?.id ?? null);

    // Real nights replace the demo CPAP rows entirely, so demo-only metrics (e.g. pressure) never mix in.
    const { error: clearErr } = await admin
      .from('hl_observations')
      .delete()
      .eq('user_id', user.id)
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
        .eq('id', source?.id);
      throw upsertErr;
    }

    const nights = parsed.nights;
    return NextResponse.json({
      ok: true,
      format: parsed.format,
      formatLabel: CPAP_FORMAT_LABELS[parsed.format],
      importedNights: nights.length,
      importedCount: rows.length,
      firstNight: nights[0]?.nightOf ?? null,
      lastNight: nights[nights.length - 1]?.nightOf ?? null,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: errorMessage(err, 'CPAP import failed') }, { status: 400 });
  }
}
