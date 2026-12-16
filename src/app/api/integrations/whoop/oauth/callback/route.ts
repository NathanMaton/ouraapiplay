import { NextRequest, NextResponse } from 'next/server';
import { getAppBaseUrl, getWhoopRedirectUri } from '@/lib/auth';
import { encryptJson, sanitizeOAuthReturnOrigin, verifyOAuthState } from '@/lib/crypto';
import { getAdminSupabase } from '@/lib/supabase';
import { syncWhoopForUser, verifyWhoopToken } from '@/lib/whoop';

export async function GET(req: NextRequest) {
  const callbackBaseUrl = getAppBaseUrl(req);
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const oauthError = req.nextUrl.searchParams.get('error');

  const parsed = state ? verifyOAuthState(state, 'whoop') : null;
  const returnBaseUrl = sanitizeOAuthReturnOrigin(parsed?.returnOrigin, callbackBaseUrl);

  if (oauthError) {
    return NextResponse.redirect(
      `${returnBaseUrl}/?tab=sources&error=${encodeURIComponent(oauthError)}`
    );
  }
  if (!code || !state) {
    return NextResponse.redirect(`${returnBaseUrl}/?tab=sources&error=missing_oauth_params`);
  }
  if (!parsed) {
    return NextResponse.redirect(`${returnBaseUrl}/?tab=sources&error=invalid_oauth_state`);
  }

  const clientId = process.env.WHOOP_CLIENT_ID;
  const clientSecret = process.env.WHOOP_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${returnBaseUrl}/?tab=sources&error=whoop_oauth_not_configured`);
  }

  try {
    const redirectUri = getWhoopRedirectUri(req);
    const tokenRes = await fetch('https://api.prod.whoop.com/oauth/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!tokenRes.ok) {
      const txt = await tokenRes.text();
      return NextResponse.redirect(
        `${returnBaseUrl}/?tab=sources&error=${encodeURIComponent(`Whoop token exchange failed: ${txt.slice(0, 120)}`)}`
      );
    }

    const tok = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };
    const profile = await verifyWhoopToken(tok.access_token);
    const admin = getAdminSupabase();

    const { data: source, error: srcErr } = await admin
      .from('hl_sources')
      .upsert(
        {
          user_id: parsed.userId,
          provider: 'whoop',
          category: 'wearable',
          display_name: 'Whoop',
          status: 'connected',
          auth_type: 'oauth2',
          external_user_id: profile.user_id,
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      .select('id')
      .single();
    if (srcErr || !source) throw srcErr || new Error('Source upsert failed');

    const expiresAt = tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined;
    await admin.from('hl_source_credentials').upsert({
      source_id: source.id,
      user_id: parsed.userId,
      credentials_enc: encryptJson({
        access_token: tok.access_token,
        refresh_token: tok.refresh_token,
        expires_at: expiresAt,
        auth_type: 'oauth2',
      }),
      expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      updated_at: new Date().toISOString(),
    });

    await syncWhoopForUser(admin, parsed.userId, 30);
    return NextResponse.redirect(`${returnBaseUrl}/?tab=sources&connected=whoop`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Whoop OAuth failed';
    return NextResponse.redirect(`${returnBaseUrl}/?tab=sources&error=${encodeURIComponent(msg)}`);
  }
}
