import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { parseWhoopCsvExport } from '@/lib/whoop';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { csv?: string };
    const csv = (body.csv || '').trim();
    if (!csv) {
      return NextResponse.json({ error: 'CSV content is required' }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const { data: source } = await admin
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

    const rows = parseWhoopCsvExport(csv, user.id, source?.id ?? null);
    if (rows.length === 0) {
      return NextResponse.json(
        {
          error:
            'No recognizable Whoop rows found. Upload physiological_cycles.csv from your Whoop data export.',
        },
        { status: 400 }
      );
    }

    const { error: upsertErr } = await admin
      .from('hl_observations')
      .upsert(rows, { onConflict: 'user_id,provider,metric_key,observed_at' });
    if (upsertErr) throw upsertErr;

    return NextResponse.json({ ok: true, importedCount: rows.length });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Whoop CSV import failed' },
      { status: 400 }
    );
  }
}
