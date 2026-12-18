import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthError } from './auth';
import { isTestModeStripeKey, mapStripeSubscriptionToPlan } from './stripe';

export async function getBillingSubscription(admin: SupabaseClient, userId: string, testMode: boolean) {
  const { data, error } = await admin
    .from('hl_subscriptions')
    .select(
      'plan, status, test_mode, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
    throw error;
  }

  return data && Boolean(data.test_mode) === testMode ? data : null;
}

export async function requireProSubscription(admin: SupabaseClient, userId: string) {
  const subscription = await getBillingSubscription(admin, userId, isTestModeStripeKey(process.env.STRIPE_SECRET_KEY));
  if (subscription?.plan !== 'pro' || mapStripeSubscriptionToPlan(subscription.status) !== 'pro') {
    throw new AuthError('An active Lab of One Pro subscription or trial is required.', 402);
  }
}
