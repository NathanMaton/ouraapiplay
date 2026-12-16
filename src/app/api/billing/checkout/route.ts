import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  assertStripeSecretKey,
  createStripeCheckoutSession,
  isTestModeStripeKey,
  PRO_PRICING,
  resolveStripeProPriceId,
  StripeBillingError,
  type BillingInterval,
} from '@/lib/stripe';

export async function POST(req: NextRequest) {
  const testMode = isTestModeStripeKey(process.env.STRIPE_SECRET_KEY);
  try {
    const { user } = await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as { interval?: string };
    const interval: BillingInterval = body.interval === 'year' ? 'year' : 'month';

    const secretKey = assertStripeSecretKey(process.env.STRIPE_SECRET_KEY);
    if (!(process.env.STRIPE_WEBHOOK_SECRET || '').trim()) {
      return NextResponse.json(
        {
          error: 'Stripe webhooks are not configured yet (missing STRIPE_WEBHOOK_SECRET).',
          testMode,
          configured: false,
        },
        { status: 503 }
      );
    }
    const priceId = resolveStripeProPriceId(interval);
    if (!priceId) {
      const envName =
        interval === 'year'
          ? 'STRIPE_PRO_ANNUAL_PRICE_ID'
          : 'STRIPE_PRO_MONTHLY_PRICE_ID (or STRIPE_PRO_PRICE_ID)';
      return NextResponse.json(
        {
          error: `Stripe billing is not configured yet for ${interval === 'year' ? 'annual' : 'monthly'} billing (missing ${envName}).`,
          testMode,
          configured: false,
        },
        { status: 503 }
      );
    }

    const admin = getAdminSupabase();
    const { data: existing, error: existingError } = await admin
      .from('hl_subscriptions')
      .select('stripe_customer_id, stripe_subscription_id, status, test_mode')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingError) {
      return NextResponse.json(
        {
          error: 'Subscription storage is not ready yet. Please retry once billing tables are available.',
          testMode,
          configured: false,
        },
        { status: 503 }
      );
    }

    const sameModeSub = existing && Boolean(existing.test_mode) === testMode ? existing : null;
    if (
      sameModeSub &&
      ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(sameModeSub.status || '')
    ) {
      return NextResponse.json(
        { error: 'You already have an active Pro subscription. Use Manage billing instead.' },
        { status: 409 }
      );
    }
    const origin = getAppBaseUrl(req);
    const isFirstTrial = !sameModeSub?.stripe_subscription_id;
    const session = await createStripeCheckoutSession({
      secretKey,
      priceId,
      userId: user.id,
      email: user.email,
      customerId: sameModeSub?.stripe_customer_id || null,
      trialPeriodDays: isFirstTrial ? PRO_PRICING.trialDays : undefined,
      successUrl: `${origin}/?tab=sources&billing=success`,
      cancelUrl: `${origin}/?tab=sources&billing=canceled&plan=pro&interval=${interval}`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      interval,
      trialDays: isFirstTrial ? PRO_PRICING.trialDays : 0,
      testMode,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof StripeBillingError) {
      return NextResponse.json(
        { error: err.message, testMode, configured: false },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to start checkout' },
      { status: 500 }
    );
  }
}
