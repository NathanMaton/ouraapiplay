import crypto from 'crypto';

const STRIPE_API_BASE = 'https://api.stripe.com/v1';

export class StripeTestModeError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

export function isTestModeStripeKey(key: string | undefined | null): boolean {
  return typeof key === 'string' && key.trim().startsWith('sk_test_');
}

export function assertStripeTestModeKey(key: string | undefined | null): string {
  const trimmed = (key || '').trim();
  if (!trimmed) {
    throw new StripeTestModeError(
      'Stripe test mode is not configured yet (missing STRIPE_SECRET_KEY). Live pricing awaits approval.',
      503
    );
  }
  if (!trimmed.startsWith('sk_test_')) {
    throw new StripeTestModeError(
      'Live Stripe keys are blocked until live pricing is approved. Configure a sk_test_ key for test mode.',
      403
    );
  }
  return trimmed;
}

export function isStripeTestModeConfigured(): boolean {
  return (
    isTestModeStripeKey(process.env.STRIPE_SECRET_KEY) &&
    Boolean((process.env.STRIPE_PRO_PRICE_ID || '').trim())
  );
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
  const key = assertStripeTestModeKey(secretKey);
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
    throw new StripeTestModeError(
      json.error?.message || `Stripe request failed (${res.status})`,
      res.status >= 400 && res.status < 500 ? res.status : 502
    );
  }
  return json;
}

export async function createStripeTestCheckoutSession(args: {
  secretKey: string;
  priceId: string;
  userId: string;
  email?: string | null;
  customerId?: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ id: string; url: string }> {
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
  if (args.customerId) {
    params.customer = args.customerId;
  } else if (args.email) {
    params.customer_email = args.email;
  }

  return stripePost<{ id: string; url: string }>(args.secretKey, '/checkout/sessions', params);
}

export async function createStripeTestPortalSession(args: {
  secretKey: string;
  customerId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  return stripePost<{ url: string }>(args.secretKey, '/billing_portal/sessions', {
    customer: args.customerId,
    return_url: args.returnUrl,
  });
}

export async function cancelStripeTestSubscription(args: {
  secretKey: string;
  subscriptionId: string;
}): Promise<void> {
  const key = assertStripeTestModeKey(args.secretKey);
  const res = await fetch(
    `${STRIPE_API_BASE}/subscriptions/${encodeURIComponent(args.subscriptionId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${key}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new StripeTestModeError(
      json.error?.message || `Failed to cancel Stripe test subscription (${res.status})`,
      502
    );
  }
}
