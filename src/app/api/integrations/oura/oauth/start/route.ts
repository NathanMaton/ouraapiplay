import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, requireUser } from '@/lib/auth';
import { signOAuthState } from '@/lib/crypto';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const clientId = process.env.OURA_CLIENT_ID;
    if (!clientId || !process.env.OURA_CLIENT_SECRET) {
      return NextResponse.json(
        {
          error:
            'OURA_CLIENT_ID and OURA_CLIENT_SECRET are not configured on Vercel yet. You can connect immediately with an Oura Personal Access Token.',
        },
        { status: 400 }
      );
    }
    const redirectUri = `${getAppBaseUrl(req)}/api/integrations/oura/oauth/callback`;
    const state = signOAuthState({ userId: user.id, provider: 'oura', ts: Date.now() });
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'daily personal heartrate workout session spo2',
      state,
    });
    return NextResponse.json({
      authorizeUrl: `https://cloud.ouraring.com/oauth/authorize?${params.toString()}`,
      redirectUri,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to start Oura OAuth' }, { status: 500 });
  }
}
