import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  assertStripeSecretKey,
  createStripePortalSession,
  isTestModeStripeKey,
  StripeBillingError,
} from '@/lib/stripe';

export async function POST(req: NextRequest) {
  const testMode = isTestModeStripeKey(process.env.STRIPE_SECRET_KEY);
  try {
    const { user } = await requireUser(req);
    const secretKey = assertStripeSecretKey(process.env.STRIPE_SECRET_KEY);
    const admin = getAdminSupabase();

    const { data: sub, error } = await admin
      .from('hl_subscriptions')
      .select('stripe_customer_id, test_mode')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      throw error;
    }

    const sameModeCustomerId =
      sub && Boolean(sub.test_mode) === testMode ? sub.stripe_customer_id : null;

    if (!sameModeCustomerId) {
      return NextResponse.json(
        { error: 'No Stripe customer found for this account yet.' },
        { status: 404 }
      );
    }

    const origin = getAppBaseUrl(req);
    const portal = await createStripePortalSession({
      secretKey,
      customerId: sameModeCustomerId,
      returnUrl: `${origin}/?tab=sources`,
    });

    return NextResponse.json({ url: portal.url, testMode });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof StripeBillingError) {
      return NextResponse.json(
        { error: err.message, testMode },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to open billing portal' },
      { status: 500 }
    );
  }
}
