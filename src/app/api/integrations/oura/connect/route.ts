import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { encryptJson } from '@/lib/crypto';
import { syncOuraForUser, verifyOuraToken } from '@/lib/oura';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { token?: string };
    const token = (body.token || '').trim();
    if (!token) {
      return NextResponse.json({ error: 'Oura Personal Access Token is required' }, { status: 400 });
    }

    const profile = await verifyOuraToken(token);
    const admin = getAdminSupabase();

    const { data: source, error: srcErr } = await admin
      .from('hl_sources')
      .upsert(
        {
          user_id: user.id,
          provider: 'oura',
          category: 'wearable',
          display_name: 'Oura Ring',
          status: 'connected',
          auth_type: 'pat',
          external_user_id: profile.id,
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      .select('id')
      .single();

    if (srcErr || !source) {
      throw new Error(srcErr?.message || 'Failed to save Oura source');
    }

    const { error: credErr } = await admin.from('hl_source_credentials').upsert({
      source_id: source.id,
      user_id: user.id,
      credentials_enc: encryptJson({ access_token: token, auth_type: 'pat' }),
      expires_at: null,
      updated_at: new Date().toISOString(),
    });
    if (credErr) throw credErr;

    const syncResult = await syncOuraForUser(admin, user.id, 30);
    return NextResponse.json({ ok: true, profile, syncResult });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to connect Oura' },
      { status: 400 }
    );
  }
}
