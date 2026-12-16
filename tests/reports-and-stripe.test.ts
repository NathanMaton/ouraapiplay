import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { buildClinicianReportSnapshot } from '../src/lib/clinician-report';
import {
  assertStripeSecretKey,
  buildStripeCheckoutParams,
  isLiveModeStripeKey,
  isTestModeStripeKey,
  getConfiguredStripeIntervals,
  mapStripeSubscriptionToPlan,
  matchesStripeKeyMode,
  PRO_PRICING,
  StripeConfigError,
  verifyStripeWebhookSignature,
} from '../src/lib/stripe';
import type { DailySummary, Experiment, ExperimentLog } from '../src/lib/types';

function makeDay(date: string, overrides: Partial<DailySummary> = {}): DailySummary {
  return {
    date,
    whoop_recovery: null,
    whoop_hrv: null,
    whoop_rhr: null,
    whoop_strain: null,
    whoop_sleep_min: null,
    whoop_sleep_perf: null,
    oura_readiness: null,
    oura_sleep_score: null,
    oura_activity_score: null,
    oura_hrv: null,
    oura_rhr: null,
    oura_sleep_min: null,
    energy_level: null,
    focus_level: null,
    mood_level: null,
    combined_hrv: null,
    combined_sleep_hrs: null,
    camera_posture: null,
    camera_desk_min: null,
    cpap_ahi: null,
    cpap_usage_hrs: null,
    cpap_leak_95: null,
    cpap_pressure: null,
    cpap_pressure_95: null,
    note: null,
    ...overrides,
  };
}

test('buildClinicianReportSnapshot summarizes CPAP compliance, wearables, experiments and redacts notes by default', () => {
  const days: DailySummary[] = [
    makeDay('2026-12-10', {
      cpap_usage_hrs: 6.5,
      cpap_ahi: 1.2,
      cpap_leak_95: 10,
      cpap_pressure: 9.2,
      combined_hrv: 62,
      whoop_recovery: 78,
      combined_sleep_hrs: 7.4,
      note: 'Private journal note',
    }),
    makeDay('2026-12-11', {
      cpap_usage_hrs: 3.5,
      cpap_ahi: 2.8,
      cpap_leak_95: 28,
      cpap_pressure: 10.0,
      combined_hrv: 50,
      whoop_recovery: 60,
      combined_sleep_hrs: 6.0,
      note: 'Mask slipped',
    }),
  ];

  const exp: Experiment = {
    id: 'exp-1',
    user_id: 'u1',
    title: 'Chin strap',
    hypothesis: 'Lower leak',
    protocol: 'Wear nightly',
    target_metrics: ['leak_95_l_min'],
    status: 'active',
    started_at: '2026-12-11',
    ended_at: null,
    notes: '',
    created_at: '2026-12-11T00:00:00Z',
    updated_at: '2026-12-11T00:00:00Z',
  };
  const logs: ExperimentLog[] = [];

  const snap = buildClinicianReportSnapshot(days, [exp], logs, {
    title: 'Sleep Clinic 14d',
    windowDays: 14,
    includeCpap: true,
    includeWearables: true,
    includeExperiments: true,
    includeNotes: false,
    generatedAt: '2026-12-12T00:00:00Z',
  });

  assert.equal(snap.cpap?.nightsRecorded, 2);
  assert.equal(snap.cpap?.nightsOver4h, 1);
  assert.equal(snap.cpap?.compliance4hPct, 50);
  assert.equal(snap.cpap?.highLeakNights, 1);
  assert.equal(snap.wearables?.avgHrv, 56);
  assert.equal(snap.experiments.length, 1);
  assert.equal(snap.dailyRows.every((r) => r.note === undefined), true);

  // Excluded sections must not leak into experiment metrics; 3h59m must not count as >=4h compliance;
  // experiments ended before the report window must be excluded.
  const oldExp: Experiment = {
    ...exp,
    id: 'exp-old',
    title: 'Old finished trial',
    status: 'completed',
    started_at: '2026-09-01',
    ended_at: '2026-09-15',
  };
  const filteredSnap = buildClinicianReportSnapshot(days, [exp, oldExp], logs, {
    title: 'Wearables + Experiments Only',
    windowDays: 14,
    includeCpap: false,
    includeWearables: true,
    includeExperiments: true,
    includeNotes: false,
  });
  assert.equal(filteredSnap.experiments.length, 1);
  assert.equal(filteredSnap.experiments[0].sameDay.metrics.some((m) => m.metric === 'leak_95_l_min'), false);

  const exactSnap = buildClinicianReportSnapshot(
    [makeDay('2026-12-11', { cpap_usage_hrs: 4.0 })],
    [],
    [],
    {
      windowDays: 14,
      includeCpap: true,
      includeWearables: false,
      includeExperiments: false,
      includeNotes: false,
      rawCpapUsageByDate: { '2026-12-11': 3.9833 },
    }
  );
  assert.equal(exactSnap.cpap?.nightsOver4h, 0);
  assert.equal(exactSnap.cpap?.compliance4hPct, 0);
});

test('Stripe helpers accept test and live keys and verify HMAC webhook signatures', () => {
  assert.equal(isTestModeStripeKey('sk_test_123'), true);
  assert.equal(isTestModeStripeKey('rk_test_123'), true);
  assert.equal(isTestModeStripeKey('sk_live_123'), false);
  assert.equal(isLiveModeStripeKey('sk_live_123'), true);
  assert.equal(isLiveModeStripeKey('rk_live_123'), true);
  assert.equal(isLiveModeStripeKey('sk_test_123'), false);
  assert.equal(assertStripeSecretKey('sk_test_abc'), 'sk_test_abc');
  assert.equal(assertStripeSecretKey(' sk_live_abc '), 'sk_live_abc');
  assert.equal(assertStripeSecretKey('rk_live_abc'), 'rk_live_abc');
  assert.throws(() => assertStripeSecretKey('pk_live_abc'), StripeConfigError);
  assert.throws(() => assertStripeSecretKey(''), StripeConfigError);

  assert.equal(mapStripeSubscriptionToPlan('active'), 'pro');
  assert.equal(mapStripeSubscriptionToPlan('trialing'), 'pro');
  assert.equal(mapStripeSubscriptionToPlan('canceled'), 'free');

  const secret = 'whsec_test_secret';
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', livemode: false });
  const ts = 1700000000;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${payload}`, 'utf8')
    .digest('hex');

  assert.equal(
    verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 10),
    true
  );
  assert.equal(
    verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 600),
    false
  );
  assert.equal(
    verifyStripeWebhookSignature(payload, `t=${ts},v1=deadbeef`, secret, ts + 10),
    false
  );

  assert.equal(PRO_PRICING.monthlyUsd, 9);
  assert.equal(PRO_PRICING.annualUsd, 79);
  assert.equal(PRO_PRICING.trialDays, 14);

  const trialParams = buildStripeCheckoutParams({
    priceId: 'price_test_annual',
    userId: 'user-1',
    email: 'test@example.com',
    successUrl: 'https://labofone.app/?tab=sources&billing=success',
    cancelUrl: 'https://labofone.app/?tab=sources&billing=canceled',
    trialPeriodDays: PRO_PRICING.trialDays,
  });
  assert.equal(trialParams['subscription_data[trial_period_days]'], '14');
  assert.equal(trialParams['metadata[trial_period_days]'], '14');
  assert.equal(trialParams['line_items[0][price]'], 'price_test_annual');

  const returningParams = buildStripeCheckoutParams({
    priceId: 'price_test_monthly',
    userId: 'user-1',
    customerId: 'cus_test_1',
    successUrl: 'https://labofone.app/?tab=sources&billing=success',
    cancelUrl: 'https://labofone.app/?tab=sources&billing=canceled',
  });
  assert.equal('subscription_data[trial_period_days]' in returningParams, false);
  assert.equal(returningParams.customer, 'cus_test_1');
});

test('Stripe billing rows and config follow the configured key mode', () => {
  assert.equal(matchesStripeKeyMode({ test_mode: true }, 'sk_test_abc'), true);
  assert.equal(matchesStripeKeyMode({ test_mode: true }, 'sk_live_abc'), false);
  assert.equal(matchesStripeKeyMode({ test_mode: false }, 'rk_live_abc'), true);
  assert.equal(matchesStripeKeyMode(null, 'sk_live_abc'), false);

  const saved = { ...process.env };
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_live_abc';
    process.env.STRIPE_PRO_MONTHLY_PRICE_ID = 'price_month';
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID = 'price_year';
    delete process.env.STRIPE_WEBHOOK_SECRET;
    assert.deepEqual(getConfiguredStripeIntervals(), { monthly: false, annual: false });
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_abc';
    assert.deepEqual(getConfiguredStripeIntervals(), { monthly: true, annual: true });
  } finally {
    process.env = saved;
  }
});
