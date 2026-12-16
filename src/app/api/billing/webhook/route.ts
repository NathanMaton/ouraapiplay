import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import {
  isLiveModeStripeKey,
  mapStripeSubscriptionToPlan,
  verifyStripeWebhookSignature,
} from '@/lib/stripe';

interface StripeWebhookEvent {
  id: string;
  type: string;
  livemode?: boolean;
  data?: {
    object?: Record<string, unknown>;
  };
}

export async function POST(req: NextRequest) {
  try {
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      return NextResponse.json(
        { error: 'STRIPE_WEBHOOK_SECRET is not configured.' },
        { status: 503 }
      );
    }

    const rawBody = await req.text();
    const sig = req.headers.get('stripe-signature');
    if (!verifyStripeWebhookSignature(rawBody, sig, webhookSecret)) {
      return NextResponse.json({ error: 'Invalid Stripe webhook signature' }, { status: 400 });
    }

    const event = JSON.parse(rawBody) as StripeWebhookEvent;
    const liveMode = isLiveModeStripeKey(process.env.STRIPE_SECRET_KEY);
    if (Boolean(event.livemode) !== liveMode) {
      return NextResponse.json({ received: true, ignored: 'mode_mismatch' });
    }
    const testMode = !liveMode;

    const obj = event.data?.object || {};
    const admin = getAdminSupabase();

    if (event.type === 'checkout.session.completed') {
      const metadata = (obj.metadata || {}) as Record<string, string>;
      const userId =
        metadata.user_id || (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : null);
      const customerId = typeof obj.customer === 'string' ? obj.customer : null;
      const subscriptionId = typeof obj.subscription === 'string' ? obj.subscription : null;

      if (userId) {
        const { data: existing } = await admin
          .from('hl_subscriptions')
          .select('stripe_subscription_id, status, current_period_end')
          .eq('user_id', userId)
          .maybeSingle();

        const sameSubscription = Boolean(
          existing && subscriptionId && existing.stripe_subscription_id === subscriptionId
        );
        const alreadyCanceled =
          sameSubscription &&
          ['canceled', 'incomplete_expired', 'unpaid'].includes(existing?.status || '');

        if (!alreadyCanceled) {
          const trialDays = Math.floor(Number(metadata.trial_period_days) || 0);
          const isTrial = trialDays > 0;
          const createdSec = Number(obj.created);
          const createdMs =
            Number.isFinite(createdSec) && createdSec > 0 ? createdSec * 1000 : Date.now();
          const estimatedTrialEnd = isTrial
            ? new Date(createdMs + trialDays * 86_400_000).toISOString()
            : null;

          const nextStatus =
            sameSubscription && existing?.status && existing.status !== 'inactive'
              ? existing.status
              : isTrial
                ? 'trialing'
                : 'active';
          const nextPeriodEnd =
            sameSubscription && existing?.current_period_end
              ? existing.current_period_end
              : estimatedTrialEnd;

          const { error } = await admin.from('hl_subscriptions').upsert(
            {
              user_id: userId,
              plan: mapStripeSubscriptionToPlan(nextStatus),
              status: nextStatus,
              test_mode: testMode,
              stripe_customer_id: customerId,
              stripe_subscription_id: subscriptionId,
              current_period_end: nextPeriodEnd,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
          if (error) throw error;
        }
      }
    } else if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const metadata = (obj.metadata || {}) as Record<string, string>;
      const customerId = typeof obj.customer === 'string' ? obj.customer : null;
      const subscriptionId = typeof obj.id === 'string' ? obj.id : null;
      const status =
        event.type === 'customer.subscription.deleted'
          ? 'canceled'
          : typeof obj.status === 'string'
            ? obj.status
            : 'inactive';
      const plan = mapStripeSubscriptionToPlan(status);
      const periodEndSec = Number(obj.current_period_end);
      const currentPeriodEnd =
        Number.isFinite(periodEndSec) && periodEndSec > 0
          ? new Date(periodEndSec * 1000).toISOString()
          : null;
      const cancelAtPeriodEnd = Boolean(obj.cancel_at_period_end);
      const items = (obj.items as { data?: { price?: { id?: string } }[] } | undefined)?.data;
      const priceId = items?.[0]?.price?.id || null;

      let userId: string | null = metadata.user_id || null;
      if (!userId && customerId) {
        const { data: existing } = await admin
          .from('hl_subscriptions')
          .select('user_id')
          .eq('stripe_customer_id', customerId)
          .maybeSingle();
        userId = existing?.user_id || null;
      }

      if (userId) {
        if (event.type === 'customer.subscription.deleted') {
          const { data: existing } = await admin
            .from('hl_subscriptions')
            .select('user_id')
            .eq('user_id', userId)
            .maybeSingle();
          if (!existing) {
            return NextResponse.json({ received: true, testMode });
          }
        }
        const { error } = await admin.from('hl_subscriptions').upsert(
          {
            user_id: userId,
            plan,
            status,
            test_mode: testMode,
            stripe_customer_id: customerId,
            stripe_subscription_id: subscriptionId,
            stripe_price_id: priceId,
            current_period_end: currentPeriodEnd,
            cancel_at_period_end: cancelAtPeriodEnd,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
        if (error) throw error;
      }
    }

    return NextResponse.json({ received: true, testMode });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook handling failed' },
      { status: 500 }
    );
  }
}
