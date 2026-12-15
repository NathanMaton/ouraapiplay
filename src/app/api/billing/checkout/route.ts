import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  assertStripeTestModeKey,
  createStripeTestCheckoutSession,
  StripeTestModeError,
} from '@/lib/stripe';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const secretKey = assertStripeTestModeKey(process.env.STRIPE_SECRET_KEY);
    const priceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
    if (!priceId) {
      return NextResponse.json(
        {
          error:
            'Stripe test mode is not configured yet (missing STRIPE_PRO_PRICE_ID). Live pricing awaits approval.',
          testMode: true,
          configured: false,
        },
        { status: 503 }
      );
    }

    const admin = getAdminSupabase();
    const { data: existing } = await admin
      .from('hl_subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle();

    const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, '');
    const session = await createStripeTestCheckoutSession({
      secretKey,
      priceId,
      userId: user.id,
      email: user.email,
      customerId: existing?.stripe_customer_id || null,
      successUrl: `${origin}/?tab=sources&billing=success`,
      cancelUrl: `${origin}/?tab=sources&billing=canceled`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      testMode: true,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof StripeTestModeError) {
      return NextResponse.json(
        { error: err.message, testMode: true, configured: false },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to start test checkout' },
      { status: 500 }
    );
  }
}
