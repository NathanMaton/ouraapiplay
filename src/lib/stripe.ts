import crypto from 'crypto';

const STRIPE_API_BASE = 'https://api.stripe.com/v1';

export type BillingInterval = 'month' | 'year';

export const PRO_PRICING = {
  monthlyUsd: 9,
  annualUsd: 79,
  trialDays: 14,
} as const;

export class StripeConfigError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

const TEST_KEY_PREFIXES = ['sk_test_', 'rk_test_'];
const LIVE_KEY_PREFIXES = ['sk_live_', 'rk_live_'];

function hasPrefix(key: string | undefined | null, prefixes: string[]): boolean {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  return prefixes.some((prefix) => trimmed.startsWith(prefix));
}

export function isTestModeStripeKey(key: string | undefined | null): boolean {
  return hasPrefix(key, TEST_KEY_PREFIXES);
}

export function isLiveModeStripeKey(key: string | undefined | null): boolean {
  return hasPrefix(key, LIVE_KEY_PREFIXES);
}

export function isValidStripeSecretKey(key: string | undefined | null): boolean {
  return isTestModeStripeKey(key) || isLiveModeStripeKey(key);
}

export function assertStripeSecretKey(key: string | undefined | null): string {
  const trimmed = (key || '').trim();
  if (!trimmed) {
    throw new StripeConfigError(
      'Stripe is not configured yet (missing STRIPE_SECRET_KEY). Checkout stays disabled until the Stripe key is added.',
      503
    );
  }
  if (!isValidStripeSecretKey(trimmed)) {
    throw new StripeConfigError(
      'STRIPE_SECRET_KEY must be a Stripe secret or restricted key (sk_/rk_, test or live).',
      503
    );
  }
  return trimmed;
}

export function resolveStripeProPriceId(interval: BillingInterval = 'month'): string {
  if (interval === 'year') {
    return (process.env.STRIPE_PRO_ANNUAL_PRICE_ID || '').trim();
  }
  return (process.env.STRIPE_PRO_MONTHLY_PRICE_ID || process.env.STRIPE_PRO_PRICE_ID || '').trim();
}

export function getConfiguredStripeIntervals(): { monthly: boolean; annual: boolean } {
  const hasKey =
    isValidStripeSecretKey(process.env.STRIPE_SECRET_KEY) &&
    Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim());
  return {
    monthly: hasKey && Boolean(resolveStripeProPriceId('month')),
    annual: hasKey && Boolean(resolveStripeProPriceId('year')),
  };
}

export function matchesStripeKeyMode(
  row: { test_mode?: boolean | null } | null | undefined,
  key: string | undefined | null = process.env.STRIPE_SECRET_KEY
): boolean {
  return Boolean(row) && Boolean(row?.test_mode) === !isLiveModeStripeKey(key);
}

export function isStripeConfigured(): boolean {
  const intervals = getConfiguredStripeIntervals();
  return intervals.monthly || intervals.annual;
}

export function mapStripeSubscriptionToPlan(status: string | null | undefined): 'free' | 'pro' {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'active' || normalized === 'trialing') {
    return 'pro';
  }
  return 'free';
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!timestampPart || signatures.length === 0) return false;

  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp) || Math.abs(nowSec - timestamp) > toleranceSec) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8');
    if (sigBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expectedBuf);
  });
}

async function stripePost<T>(
  secretKey: string,
  path: string,
  params: Record<string, string>
): Promise<T> {
  const key = assertStripeSecretKey(secretKey);
  const body = new URLSearchParams(params);
  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) {
    throw new StripeConfigError(
      json.error?.message || `Stripe request failed (${res.status})`,
      res.status >= 400 && res.status < 500 ? res.status : 502
    );
  }
  return json;
}

export function buildStripeCheckoutParams(args: {
  priceId: string;
  userId: string;
  email?: string | null;
  customerId?: string | null;
  successUrl: string;
  cancelUrl: string;
  trialPeriodDays?: number;
}): Record<string, string> {
  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': args.priceId,
    'line_items[0][quantity]': '1',
    client_reference_id: args.userId,
    'metadata[user_id]': args.userId,
    'subscription_data[metadata][user_id]': args.userId,
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    allow_promotion_codes: 'true',
  };
  if (args.trialPeriodDays && args.trialPeriodDays > 0) {
    const days = String(Math.floor(args.trialPeriodDays));
    params['subscription_data[trial_period_days]'] = days;
    params['metadata[trial_period_days]'] = days;
  }
  if (args.customerId) {
    params.customer = args.customerId;
  } else if (args.email) {
    params.customer_email = args.email;
  }
  return params;
}

export async function createStripeCheckoutSession(args: {
  secretKey: string;
  priceId: string;
  userId: string;
  email?: string | null;
  customerId?: string | null;
  successUrl: string;
  cancelUrl: string;
  trialPeriodDays?: number;
}): Promise<{ id: string; url: string }> {
  const params = buildStripeCheckoutParams(args);
  return stripePost<{ id: string; url: string }>(args.secretKey, '/checkout/sessions', params);
}

export async function createStripePortalSession(args: {
  secretKey: string;
  customerId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  return stripePost<{ url: string }>(args.secretKey, '/billing_portal/sessions', {
    customer: args.customerId,
    return_url: args.returnUrl,
  });
}

export async function cancelStripeSubscription(args: {
  secretKey: string;
  subscriptionId: string;
}): Promise<void> {
  const key = assertStripeSecretKey(args.secretKey);
  const res = await fetch(
    `${STRIPE_API_BASE}/subscriptions/${encodeURIComponent(args.subscriptionId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${key}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new StripeConfigError(
      json.error?.message || `Failed to cancel Stripe subscription (${res.status})`,
      502
    );
  }
}
