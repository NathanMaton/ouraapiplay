import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMorningBrief } from '../src/lib/morning-brief';
import type { DailySummary, Experiment, ExperimentLog, HealthSource } from '../src/lib/types';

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

test('buildMorningBrief summarizes recovery, HRV delta vs 7d, CPAP seal, training, experiments, and freshness', () => {
  const days: DailySummary[] = [
    makeDay('2026-12-12', { combined_hrv: 50 }),
    makeDay('2026-12-13', { combined_hrv: 54 }),
    makeDay('2026-12-14', { combined_hrv: 52 }),
    makeDay('2026-12-15', {
      whoop_recovery: 82,
      oura_readiness: 86,
      combined_hrv: 60,
      combined_sleep_hrs: 7.5,
      cpap_ahi: 1.1,
      cpap_usage_hrs: 7.2,
      cpap_leak_95: 9.5,
      cpap_pressure: 10.4,
    }),
  ];

  const sources: HealthSource[] = [
    {
      id: 's1',
      user_id: 'u1',
      provider: 'whoop',
      category: 'wearable',
      display_name: 'Whoop',
      status: 'connected',
      auth_type: 'oauth2',
      external_user_id: null,
      config: {},
      last_synced_at: '2026-12-15T14:00:00.000Z',
      last_error: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-15T14:00:00Z',
    },
    {
      id: 's2',
      user_id: 'u1',
      provider: 'cpap',
      category: 'sleep_therapy',
      display_name: 'ResMed CPAP',
      status: 'connected',
      auth_type: 'myair',
      external_user_id: null,
      config: {},
      last_synced_at: '2026-12-13T10:00:00.000Z',
      last_error: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-13T10:00:00Z',
    },
  ];

  const experiments: Experiment[] = [
    {
      id: 'e1',
      user_id: 'u1',
      title: 'Mouth tape for CPAP leak',
      hypothesis: 'Lower leak',
      protocol: 'Tape nightly',
      target_metrics: ['ahi_events_per_hr'],
      status: 'active',
      started_at: '2026-12-10',
      ended_at: null,
      notes: '',
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    },
  ];

  const logs: ExperimentLog[] = [];

  const brief = buildMorningBrief({
    dailySummaries: days,
    sources,
    experiments,
    logs,
    healthTracker: [
      {
        date: '2026-12-14',
        workout: { type: 'Upper Body', minutes: 45, miles: null },
        completedExercises: ['Bench Press'],
        weights: [{ exercise: 'Bench Press', pounds: 185, reps: 8 }],
      },
    ],
    today: '2026-12-15',
    nowMs: Date.parse('2026-12-15T16:00:00.000Z'),
  });

  assert.equal(brief.date, '2026-12-15');
  assert.equal(brief.recovery.whoopRecovery, 82);
  assert.equal(brief.recovery.ouraReadiness, 86);
  assert.equal(brief.recovery.hrvDeltaVs7d, 8);
  assert.equal(brief.cpap?.goodSeal, true);
  assert.equal(brief.latestWorkout?.date, '2026-12-14');
  assert.equal(brief.activeExperiments[0].checkedInToday, false);
  assert.equal(brief.freshness[0].stale, false);
  assert.equal(brief.freshness[1].stale, true);
  assert.ok(brief.headline.includes('WHOOP recovery 82%'));
  assert.ok(brief.headline.includes('1 experiment check-in open today'));
});

test('buildMorningBrief ignores check-in-only today row and excludes HRV older than 7 calendar days', () => {
  const days: DailySummary[] = [
    makeDay('2026-11-01', { combined_hrv: 20 }),
    makeDay('2026-11-02', { combined_hrv: 20 }),
    makeDay('2026-12-12', { combined_hrv: 50 }),
    makeDay('2026-12-13', { combined_hrv: 54 }),
    makeDay('2026-12-14', { whoop_recovery: 78, combined_hrv: 60, combined_sleep_hrs: 7.4 }),
    // Today has only a subjective check-in so far
    makeDay('2026-12-15', { energy_level: 8 }),
  ];

  const brief = buildMorningBrief({
    dailySummaries: days,
    sources: [],
    experiments: [],
    logs: [],
    healthTracker: null,
    today: '2026-12-15',
    nowMs: Date.parse('2026-12-15T16:00:00.000Z'),
  });

  assert.equal(brief.date, '2026-12-14');
  assert.equal(brief.recovery.whoopRecovery, 78);
  assert.equal(brief.recovery.hrv, 60);
  // 7-day baseline uses only Dec 12 (50) and Dec 13 (54) => avg 52 => delta +8, ignoring Nov 1-2
  assert.equal(brief.recovery.hrvDeltaVs7d, 8);
});
