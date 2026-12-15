import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { syncWhoopForUser } from '@/lib/whoop';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();
    const result = await syncWhoopForUser(admin, user.id, 30);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Whoop sync failed' },
      { status: 400 }
    );
  }
}
