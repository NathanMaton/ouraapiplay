import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptJson, decryptJson, signOAuthState, verifyOAuthState } from '../src/lib/crypto';
import { buildDailySummaries, computeExperimentImpact } from '../src/lib/analytics';
import { parseWhoopCsvExport } from '../src/lib/whoop';
import type { Experiment, ExperimentLog, HealthObservation } from '../src/lib/types';

test('encryptJson and decryptJson round-trip credentials safely', () => {
  const secret = { access_token: 'tok_123', refresh_token: 'ref_456', auth_type: 'oauth2' };
  const enc = encryptJson(secret);
  assert.ok(enc.length > 20);
  assert.ok(!enc.includes('tok_123'));
  const dec = decryptJson<typeof secret>(enc);
  assert.deepEqual(dec, secret);
});

test('signOAuthState and verifyOAuthState validate provider and signature', () => {
  const state = signOAuthState({ userId: 'user-1', provider: 'whoop', ts: Date.now() });
  const ok = verifyOAuthState(state, 'whoop');
  assert.equal(ok?.userId, 'user-1');
  assert.equal(verifyOAuthState(state, 'oura'), null);
  assert.equal(verifyOAuthState(state + 'x', 'whoop'), null);
});

test('buildDailySummaries and computeExperimentImpact calculate baseline vs during deltas', () => {
  const obs: HealthObservation[] = [
    {
      id: '1', user_id: 'u', source_id: null, provider: 'whoop', domain: 'recovery',
      metric_key: 'recovery_score', recorded_date: '2026-12-01', observed_at: '2026-12-01T08:00:00Z',
      value_num: 60, value_text: null, unit: '%', confidence: 1, metadata: {}, external_id: null,
    },
    {
      id: '2', user_id: 'u', source_id: null, provider: 'whoop', domain: 'recovery',
      metric_key: 'recovery_score', recorded_date: '2026-12-05', observed_at: '2026-12-05T08:00:00Z',
      value_num: 80, value_text: null, unit: '%', confidence: 1, metadata: {}, external_id: null,
    },
    {
      id: '3', user_id: 'u', source_id: null, provider: 'oura', domain: 'biometric',
      metric_key: 'hrv_ms', recorded_date: '2026-12-01', observed_at: '2026-12-01T08:00:00Z',
      value_num: 50, value_text: null, unit: 'ms', confidence: 1, metadata: {}, external_id: null,
    },
    {
      id: '4', user_id: 'u', source_id: null, provider: 'oura', domain: 'biometric',
      metric_key: 'hrv_ms', recorded_date: '2026-12-05', observed_at: '2026-12-05T08:00:00Z',
      value_num: 70, value_text: null, unit: 'ms', confidence: 1, metadata: {}, external_id: null,
    },
  ];
  const logs: ExperimentLog[] = [
    {
      id: 'l1', user_id: 'u', experiment_id: 'e1', log_date: '2026-12-01', adhered: false,
      energy_level: 6, focus_level: 6, mood_level: 6, tags: [], note: '', created_at: '',
    },
    {
      id: 'l2', user_id: 'u', experiment_id: 'e1', log_date: '2026-12-05', adhered: true,
      energy_level: 9, focus_level: 9, mood_level: 8, tags: [], note: '', created_at: '',
    },
  ];
  const exp: Experiment = {
    id: 'e1', user_id: 'u', title: 'Early caffeine cutoff', hypothesis: '', protocol: '',
    target_metrics: ['energy_rating', 'recovery_score', 'hrv_ms'], status: 'active',
    started_at: '2026-12-04', ended_at: null, notes: '', created_at: '', updated_at: '',
  };

  const daily = buildDailySummaries(obs, logs);
  assert.equal(daily.length, 2);
  const impact = computeExperimentImpact(exp, daily, logs);
  const energy = impact.metrics.find((m) => m.metric === 'energy_rating');
  const rec = impact.metrics.find((m) => m.metric === 'recovery_score');
  const hrv = impact.metrics.find((m) => m.metric === 'hrv_ms');
  assert.equal(energy?.delta, 3);
  assert.equal(rec?.delta, 20);
  assert.equal(hrv?.delta, 20);
});

test('parseWhoopCsvExport parses physiological_cycles.csv rows', () => {
  const csv = [
    'Cycle start time,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Asleep duration (min),Sleep performance %',
    '2026-12-10 22:00:00,78,54,68,13.2,445,89',
  ].join('\n');
  const rows = parseWhoopCsvExport(csv, 'user-1', 'src-1');
  assert.equal(rows.length, 6);
  assert.equal(rows[0].provider, 'whoop');
  assert.equal(rows[0].recorded_date, '2026-12-10');
});
