import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { getBillingSubscription } from '@/lib/subscription';
import {
  getConfiguredStripeIntervals,
  isStripeConfigured,
  isTestModeStripeKey,
  PRO_PRICING,
} from '@/lib/stripe';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();
    const configured = isStripeConfigured();
    const intervals = getConfiguredStripeIntervals();
    const testMode = isTestModeStripeKey(process.env.STRIPE_SECRET_KEY);

    const sameModeSub = await getBillingSubscription(admin, user.id, testMode);

    return NextResponse.json({
      plan: sameModeSub?.plan === 'pro' ? 'pro' : 'free',
      status: sameModeSub?.status || 'inactive',
      testMode,
      configured,
      intervals,
      pricing: PRO_PRICING,
      trialEligible: !sameModeSub?.stripe_subscription_id,
      hasCustomer: Boolean(sameModeSub?.stripe_customer_id),
      currentPeriodEnd: sameModeSub?.current_period_end || null,
      cancelAtPeriodEnd: Boolean(sameModeSub?.cancel_at_period_end),
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load billing status' },
      { status: 500 }
    );
  }
}
