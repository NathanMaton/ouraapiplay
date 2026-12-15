import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { parseWhoopCsvExport } from '@/lib/whoop';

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
    const body = (await req.json()) as { csv?: string };
    const csv = (body.csv || '').trim();
    if (!csv) {
      return NextResponse.json({ error: 'CSV content is required' }, { status: 400 });
    }

    const parsed = parseWhoopCsvExport(csv, user.id, null);
    if (parsed.length === 0) {
      return NextResponse.json(
        {
          error:
            'No recognizable Whoop rows found. Upload physiological_cycles.csv from your Whoop data export.',
        },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();
    const { data: source, error: sourceErr } = await admin
      .from('hl_sources')
      .upsert(
        {
          user_id: user.id,
          provider: 'whoop',
          category: 'wearable',
          display_name: 'Whoop',
          status: 'connected',
          auth_type: 'import',
          last_synced_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      .select('id')
      .single();
    if (sourceErr) throw sourceErr;

    const rows = parsed.map((r) => ({ ...r, source_id: source?.id ?? null }));
    const days = Array.from(new Set(parsed.map((r) => r.recorded_date as string))).sort();

    // A re-upload replaces earlier CSV rows for the same date range (older imports dated cycles differently).
    const { error: clearErr } = await admin
      .from('hl_observations')
      .delete()
      .eq('user_id', user.id)
      .eq('provider', 'whoop')
      .contains('metadata', { imported_via: 'csv' })
      .gte('recorded_date', days[0])
      .lte('recorded_date', days[days.length - 1]);
    if (clearErr) throw clearErr;

    const { error: upsertErr } = await admin
      .from('hl_observations')
      .upsert(rows, { onConflict: 'user_id,provider,metric_key,observed_at' });
    if (upsertErr) {
      await admin
        .from('hl_sources')
        .update({ status: 'error', last_error: errorMessage(upsertErr, 'CSV import failed') })
        .eq('id', source?.id);
      throw upsertErr;
    }

    return NextResponse.json({ ok: true, importedCount: rows.length, importedDays: days.length });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: errorMessage(err, 'Whoop CSV import failed') },
      { status: 400 }
    );
  }
}
