import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  assertStripeTestModeKey,
  createStripeTestCheckoutSession,
  PRO_PRICING,
  resolveStripeProPriceId,
  StripeTestModeError,
  type BillingInterval,
} from '@/lib/stripe';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as { interval?: string };
    const interval: BillingInterval = body.interval === 'year' ? 'year' : 'month';

    const secretKey = assertStripeTestModeKey(process.env.STRIPE_SECRET_KEY);
    const priceId = resolveStripeProPriceId(interval);
    if (!priceId) {
      const envName =
        interval === 'year'
          ? 'STRIPE_PRO_ANNUAL_PRICE_ID'
          : 'STRIPE_PRO_MONTHLY_PRICE_ID (or STRIPE_PRO_PRICE_ID)';
      return NextResponse.json(
        {
          error: `Stripe test mode is not configured yet for ${interval === 'year' ? 'annual' : 'monthly'} billing (missing ${envName}).`,
          testMode: true,
          configured: false,
        },
        { status: 503 }
      );
    }

    const admin = getAdminSupabase();
    const { data: existing } = await admin
      .from('hl_subscriptions')
      .select('stripe_customer_id, stripe_subscription_id')
      .eq('user_id', user.id)
      .maybeSingle();

    const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, '');
    const isFirstTrial = !existing?.stripe_subscription_id;
    const session = await createStripeTestCheckoutSession({
      secretKey,
      priceId,
      userId: user.id,
      email: user.email,
      customerId: existing?.stripe_customer_id || null,
      trialPeriodDays: isFirstTrial ? PRO_PRICING.trialDays : undefined,
      successUrl: `${origin}/?tab=sources&billing=success`,
      cancelUrl: `${origin}/?tab=sources&billing=canceled`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      interval,
      trialDays: isFirstTrial ? PRO_PRICING.trialDays : 0,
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
