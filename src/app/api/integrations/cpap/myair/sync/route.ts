import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { errorMessage, syncMyAirForUser } from '@/lib/cpap-store';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const result = await syncMyAirForUser(getAdminSupabase(), user.id);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: errorMessage(err, 'myAir sync failed') }, { status: 400 });
  }
}
