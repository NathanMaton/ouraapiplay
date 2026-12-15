import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareMetricByCondition,
  computeDeepExperimentStats,
} from '../src/lib/n-of-1-stats';
import { executeCoachTool } from '../src/lib/coach-tools';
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

function makeLog(date: string, expId: string, adhered: boolean): ExperimentLog {
  return {
    id: `log-${date}`,
    user_id: 'u1',
    experiment_id: expId,
    log_date: date,
    adhered,
    energy_level: null,
    focus_level: null,
    mood_level: null,
    tags: [],
    note: '',
    created_at: `${date}T12:00:00Z`,
  };
}

const sampleExp: Experiment = {
  id: 'exp-1',
  user_id: 'u1',
  title: 'Mouth tape nightly',
  hypothesis: 'Lower leak and boost HRV',
  protocol: 'Tape before bed',
  target_metrics: ['hrv_ms', 'recovery_score'],
  status: 'active',
  started_at: '2026-12-06',
  ended_at: null,
  notes: '',
  created_at: '2026-12-06T00:00:00Z',
  updated_at: '2026-12-06T00:00:00Z',
};

test('computeDeepExperimentStats separates pre-start baseline from missed days and computes 95% CI and Hedges g', () => {
  const days: DailySummary[] = [
    // Pre-start baseline: HRV ~50, Recovery ~60
    makeDay('2026-12-01', { combined_hrv: 48, whoop_recovery: 58 }),
    makeDay('2026-12-02', { combined_hrv: 50, whoop_recovery: 60 }),
    makeDay('2026-12-03', { combined_hrv: 52, whoop_recovery: 62 }),
    makeDay('2026-12-04', { combined_hrv: 49, whoop_recovery: 59 }),
    makeDay('2026-12-05', { combined_hrv: 51, whoop_recovery: 61 }),
    // Adhered days: HRV ~65, Recovery ~78
    makeDay('2026-12-06', { combined_hrv: 64, whoop_recovery: 76 }),
    makeDay('2026-12-07', { combined_hrv: 66, whoop_recovery: 79 }),
    makeDay('2026-12-08', { combined_hrv: 65, whoop_recovery: 78 }),
    makeDay('2026-12-09', { combined_hrv: 67, whoop_recovery: 80 }),
    // Missed days inside window: HRV ~40 (must NOT pollute pre-start baseline!)
    makeDay('2026-12-10', { combined_hrv: 40, whoop_recovery: 45 }),
    makeDay('2026-12-11', { combined_hrv: 42, whoop_recovery: 47 }),
  ];
  const logs: ExperimentLog[] = [
    makeLog('2026-12-06', 'exp-1', true),
    makeLog('2026-12-07', 'exp-1', true),
    makeLog('2026-12-08', 'exp-1', true),
    makeLog('2026-12-09', 'exp-1', true),
    makeLog('2026-12-10', 'exp-1', false),
    makeLog('2026-12-11', 'exp-1', false),
  ];

  const deep = computeDeepExperimentStats(sampleExp, days, logs, { lagDays: 0 });
  assert.equal(deep.preStartDays, 5);
  assert.equal(deep.adheredDays, 4);
  assert.equal(deep.missedDays, 2);

  const hrv = deep.metrics.find((m) => m.metric === 'hrv_ms')!;
  assert.equal(hrv.preStartAvg, 50);
  assert.equal(hrv.adheredAvg, 65.5);
  assert.equal(hrv.missedAvg, 41);
  assert.equal(hrv.deltaVsPreStart, 15.5);
  assert.equal(hrv.deltaVsMissed, 24.5);
  assert.ok(hrv.ci95Low !== null && hrv.ci95Low > 10);
  assert.ok(hrv.ci95High !== null && hrv.ci95High > hrv.ci95Low);
  assert.ok(hrv.hedgesG !== null && hrv.hedgesG > 2);
  assert.equal(hrv.effectMagnitude, 'large');
  assert.equal(hrv.notable, true);
});

test('computeDeepExperimentStats supports +1 day lag for evening interventions', () => {
  const days: DailySummary[] = [
    makeDay('2026-12-04', { combined_hrv: 50 }),
    makeDay('2026-12-05', { combined_hrv: 50 }),
    // Adhered on Dec 6 & Dec 7 evening -> effect shows up on Dec 7 & Dec 8 morning
    makeDay('2026-12-06', { combined_hrv: 50 }),
    makeDay('2026-12-07', { combined_hrv: 70 }),
    makeDay('2026-12-08', { combined_hrv: 72 }),
  ];
  const logs: ExperimentLog[] = [
    makeLog('2026-12-06', 'exp-1', true),
    makeLog('2026-12-07', 'exp-1', true),
  ];

  const lag1 = computeDeepExperimentStats(sampleExp, days, logs, { lagDays: 1 });
  const hrv = lag1.metrics.find((m) => m.metric === 'hrv_ms')!;
  assert.equal(hrv.adheredAvg, 71);
  assert.equal(hrv.deltaVsPreStart, 21);
});

test('compareMetricByCondition and executeCoachTool analyze threshold conditions and date ranges', () => {
  const days: DailySummary[] = [
    makeDay('2026-12-01', { cpap_usage_hrs: 7.2, combined_hrv: 66 }),
    makeDay('2026-12-02', { cpap_usage_hrs: 6.8, combined_hrv: 64 }),
    makeDay('2026-12-03', { cpap_usage_hrs: 7.5, combined_hrv: 68 }),
    makeDay('2026-12-04', { cpap_usage_hrs: 3.5, combined_hrv: 44 }),
    makeDay('2026-12-05', { cpap_usage_hrs: 4.0, combined_hrv: 46 }),
    makeDay('2026-12-06', { cpap_usage_hrs: 3.8, combined_hrv: 45 }),
  ];

  const cmp = compareMetricByCondition(days, {
    conditionMetric: 'cpap_usage_hrs',
    operator: '>=',
    threshold: 6,
    targetMetric: 'combined_hrv',
  });
  assert.equal(cmp.metAvg, 66);
  assert.equal(cmp.unmetAvg, 45);
  assert.equal(cmp.delta, 21);
  assert.equal(cmp.notable, true);

  const rangeRes = executeCoachTool(
    'get_metric_range',
    { metric: 'combined_hrv', start_date: '2026-12-01', end_date: '2026-12-03' },
    { dailySummaries: days, experiments: [sampleExp], logs: [] }
  );
  assert.equal(rangeRes.count, 3);
  assert.equal(rangeRes.mean, 66);

  const cmpToolRes = executeCoachTool(
    'compare_conditions',
    {
      condition_metric: 'cpap_usage_hrs',
      operator: '>=',
      threshold: 6,
      target_metric: 'combined_hrv',
    },
    { dailySummaries: days, experiments: [sampleExp], logs: [] }
  );
  assert.equal((cmpToolRes.comparison as { delta: number }).delta, 21);
});

test('zero-variance groups do not fabricate Welch 95% CI and exact experiment title wins over newer substring', () => {
  const constantDays: DailySummary[] = [
    makeDay('2026-12-01', { combined_hrv: 50 }),
    makeDay('2026-12-02', { combined_hrv: 50 }),
    makeDay('2026-12-03', { combined_hrv: 50 }),
    makeDay('2026-12-06', { combined_hrv: 60 }),
    makeDay('2026-12-07', { combined_hrv: 60 }),
    makeDay('2026-12-08', { combined_hrv: 60 }),
  ];
  const logs: ExperimentLog[] = [
    makeLog('2026-12-06', 'exp-1', true),
    makeLog('2026-12-07', 'exp-1', true),
    makeLog('2026-12-08', 'exp-1', true),
  ];
  const stats = computeDeepExperimentStats(sampleExp, constantDays, logs, { lagDays: 0 });
  const hrv = stats.metrics.find((m) => m.metric === 'hrv_ms')!;
  assert.equal(hrv.ci95Low, null);
  assert.equal(hrv.ci95High, null);
  assert.equal(hrv.notable, false);

  const newerExp: Experiment = { ...sampleExp, id: 'exp-2', title: 'Mouth tape nightly v2' };
  const toolRes = executeCoachTool(
    'analyze_experiment',
    { experiment_query: 'Mouth tape nightly' },
    { dailySummaries: constantDays, experiments: [newerExp, sampleExp], logs }
  );
  assert.equal((toolRes.experiment as { id: string }).id, 'exp-1');
});
