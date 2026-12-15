import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { syncWhoopForUser } from '@/lib/whoop';
import { syncOuraForUser } from '@/lib/oura';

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
    .select('id, user_id, provider, auth_type')
    .in('provider', ['whoop', 'oura'])
    .eq('status', 'connected')
    .neq('auth_type', 'import');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const results: Array<{
    provider: string;
    ok: boolean;
    syncedCount?: number;
    error?: string;
  }> = [];

  for (const src of sources ?? []) {
    try {
      const r =
        src.provider === 'whoop'
          ? await syncWhoopForUser(admin, src.user_id, 7)
          : await syncOuraForUser(admin, src.user_id, 7);
      results.push({ provider: src.provider, ok: true, syncedCount: r.syncedCount });
    } catch (err) {
      const message = err instanceof Error ? err.message : `${src.provider} sync failed`;
      await admin
        .from('hl_sources')
        .update({
          last_error: message.slice(0, 300),
          updated_at: new Date().toISOString(),
        })
        .eq('id', src.id);
      results.push({ provider: src.provider, ok: false, error: message });
    }
  }

  return NextResponse.json({
    ok: true,
    synced: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  });
}
