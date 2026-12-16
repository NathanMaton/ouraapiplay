import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, getWhoopRedirectUri, requireUser } from '@/lib/auth';
import { sanitizeOAuthReturnOrigin, signOAuthState } from '@/lib/crypto';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const clientId = process.env.WHOOP_CLIENT_ID;
    if (!clientId || !process.env.WHOOP_CLIENT_SECRET) {
      return NextResponse.json(
        {
          error:
            'WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET are not set in Vercel yet. Create an app at developer.whoop.com and add them, or import a Whoop CSV export below.',
        },
        { status: 400 }
      );
    }
    const redirectUri = getWhoopRedirectUri(req);
    let fallbackOrigin = 'https://labofone.app';
    try {
      fallbackOrigin = new URL(redirectUri).origin;
    } catch {
      // Keep default fallback origin
    }
    const returnOrigin = sanitizeOAuthReturnOrigin(getAppBaseUrl(req), fallbackOrigin);
    const state = signOAuthState({
      userId: user.id,
      provider: 'whoop',
      ts: Date.now(),
      returnOrigin,
    });
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement',
      state,
    });
    return NextResponse.json({
      authorizeUrl: `https://api.prod.whoop.com/oauth/oauth2/auth?${params.toString()}`,
      redirectUri,
      returnOrigin,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to start Whoop OAuth' }, { status: 500 });
  }
}
