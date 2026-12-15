import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptJson, decryptJson, signOAuthState, verifyOAuthState } from '../src/lib/crypto';
import { buildAiContextSummary, buildDailySummaries, computeExperimentImpact, getCoachCalendar } from '../src/lib/analytics';
import { parseWhoopCsvExport } from '../src/lib/whoop';
import type { Experiment, ExperimentLog, HealthObservation, HealthSource } from '../src/lib/types';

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

  const withUtcStart = computeExperimentImpact({ ...exp, started_at: '2026-12-06' }, daily, [
    ...logs, { ...logs[1], id: 'l3', adhered: false },
  ]);
  assert.equal(withUtcStart.baselineDays, 1);
  assert.equal(withUtcStart.duringDays, 1);
  assert.equal(withUtcStart.metrics.find((m) => m.metric === 'energy_rating')?.baselineAvg, 6);

  const skipped = computeExperimentImpact(exp, daily, [
    { ...logs[1], id: 'l3', adhered: false, created_at: '2026-12-05T20:00:00Z' },
    { ...logs[1], created_at: '2026-12-05T08:00:00Z' },
    logs[0],
  ]);
  assert.equal(skipped.adheredDays, 0);
  assert.equal(skipped.duringDays, 0);

  const calendar = getCoachCalendar('America/Los_Angeles', new Date('2026-12-06T03:00:00Z'));
  const { text } = buildAiContextSummary(daily, [exp], logs, [], [], calendar, [
    { ...obs[0], metadata: { sample: true } },
    obs[1],
  ]);
  assert.match(text, /2026-12-05 \(America\/Los_Angeles\); yesterday: 2026-12-04/);
  assert.match(text, /1 demo\/sample and 1 non-demo/);
  assert.match(text, /0 connected, including 0 live wearable sources/);
  assert.match(text, /no intraday metric timestamps/);
  assert.match(text, /2 log entries total, 1 distinct adhered dates; 1 baseline days and 1 during days/);
  assert.match(text, /Whoop Recovery: baseline=60%, during=80% \(\+20% vs baseline\)/);
});

test('coach calendar defaults to UTC for invalid time zones and crosses month boundaries', () => {
  assert.deepEqual(getCoachCalendar('invalid zone', new Date('2026-03-01T00:01:00Z')), {
    today: '2026-03-01', yesterday: '2026-02-28', timeZone: 'UTC',
  });
});

test('coach context distinguishes file imports from live wearables', () => {
  const imported: HealthSource = {
    id: 'import', user_id: 'u', provider: 'whoop', category: 'wearable', display_name: 'Whoop CSV',
    status: 'connected', auth_type: 'import', external_user_id: null, config: {},
    last_synced_at: null, last_error: null, created_at: '', updated_at: '',
  };
  const live: HealthSource = { ...imported, id: 'live', provider: 'oura', display_name: 'Oura', auth_type: 'oauth2' };
  const { text } = buildAiContextSummary([], [], [], [imported, live], [], getCoachCalendar('UTC'), []);
  assert.match(text, /2 connected, including 1 live wearable sources/);
  assert.ok(text.includes('Whoop CSV (whoop, wearable): file import (not live)'));
});

test('parseWhoopCsvExport parses physiological_cycles.csv rows', () => {
  const csv = [
    'Cycle start time,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Asleep duration (min),Sleep performance %',
    '2026-12-10 22:00:00,78,54,68,13.2,445,89',
  ].join('\n');
  const rows = parseWhoopCsvExport(csv, 'user-1', 'src-1');
  assert.equal(rows.length, 6);
  assert.equal(rows[0].provider, 'whoop');
  assert.equal(rows[0].recorded_date, '2026-12-11');
});

test('parseWhoopCsvExport dates cycles by wake day, skips blanks, and dedupes days', () => {
  const csv = [
    '\uFEFFCycle start time,Cycle end time,Cycle timezone,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Sleep onset,Wake onset,Sleep performance %,Asleep duration (min)',
    '2026-12-14 23:39:00,,UTC-08:00,82,50,72,3.5,2026-12-14 23:39:00,2026-12-15 07:21:00,87,434',
    '2026-12-13 00:20:00,2026-12-14 23:39:00,UTC-08:00,57,54,65,16.0,2026-12-13 00:20:00,2026-12-13 07:50:00,90,428',
    '2026-12-12 22:10:00,2026-12-13 00:20:00,UTC-08:00,,,,"1.2",,,,',
    '2026-12-11 22:48:00,2026-12-12 22:10:00,UTC-08:00,,,,9.4,,,,',
  ].join('\r\n');
  const rows = parseWhoopCsvExport(csv, 'user-1', 'src-1');
  const keys = rows.map((r) => `${r.recorded_date}|${r.metric_key}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(rows.every((r) => r.value_num !== 0));
  const rec = (day: string) => rows.find((r) => r.recorded_date === day && r.metric_key === 'recovery_score');
  assert.equal(rec('2026-12-15')?.value_num, 82);
  assert.equal(rec('2026-12-13')?.value_num, 57);
  const strain12 = rows.filter((r) => r.recorded_date === '2026-12-12' && r.metric_key === 'strain_score');
  assert.equal(strain12.length, 1);
  assert.equal(strain12[0].value_num, 9.4);
  assert.equal(rows.filter((r) => r.recorded_date === '2026-12-12').length, 1);
});
