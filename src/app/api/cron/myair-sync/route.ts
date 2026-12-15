import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { errorMessage, syncMyAirForUser } from '@/lib/cpap-store';

export const maxDuration = 60;

// Vercel Cron calls this every morning with `Authorization: Bearer $CRON_SECRET`.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const admin = getAdminSupabase();
  const { data: sources, error } = await admin
    .from('hl_sources')
    .select('user_id')
    .eq('provider', 'cpap')
    .eq('status', 'connected')
    .eq('config->>myair_sync', 'true');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results = [];
  for (const { user_id } of sources ?? []) {
    try {
      const r = await syncMyAirForUser(admin, user_id, 7);
      results.push({ ok: true, nights: r.importedNights });
    } catch (err) {
      results.push({ ok: false, error: errorMessage(err, 'myAir sync failed') });
    }
  }
  return NextResponse.json({ ok: true, synced: results.filter((r) => r.ok).length, results });
}
