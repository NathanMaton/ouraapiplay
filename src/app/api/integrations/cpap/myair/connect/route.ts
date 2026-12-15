import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { connectMyAir, errorMessage } from '@/lib/cpap-store';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { email?: string; password?: string };
    const email = (body.email || '').trim();
    const password = body.password || '';
    if (!email || !password) {
      return NextResponse.json({ error: 'Your myAir email and password are required' }, { status: 400 });
    }
    const result = await connectMyAir(getAdminSupabase(), user.id, { email, password });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: errorMessage(err, 'Failed to connect myAir') }, { status: 400 });
  }
}
