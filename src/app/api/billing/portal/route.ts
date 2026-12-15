import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  assertStripeTestModeKey,
  createStripeTestPortalSession,
  StripeTestModeError,
} from '@/lib/stripe';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const secretKey = assertStripeTestModeKey(process.env.STRIPE_SECRET_KEY);
    const admin = getAdminSupabase();

    const { data: sub, error } = await admin
      .from('hl_subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      throw error;
    }

    if (!sub?.stripe_customer_id) {
      return NextResponse.json(
        { error: 'No Stripe test customer found for this account yet.' },
        { status: 404 }
      );
    }

    const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, '');
    const portal = await createStripeTestPortalSession({
      secretKey,
      customerId: sub.stripe_customer_id,
      returnUrl: `${origin}/?tab=sources`,
    });

    return NextResponse.json({ url: portal.url, testMode: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof StripeTestModeError) {
      return NextResponse.json(
        { error: err.message, testMode: true },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to open billing portal' },
      { status: 500 }
    );
  }
}
