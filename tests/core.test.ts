import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthApiError, GoTrueClient } from '@supabase/supabase-js';
import { encryptJson, decryptJson, sanitizeOAuthReturnOrigin, signOAuthState, verifyOAuthState } from '../src/lib/crypto';
import { buildAiContextSummary, buildDailySummaries, computeExperimentImpact, getCoachCalendar, hasOuraData, hasWearableData, hasWhoopData } from '../src/lib/analytics';
import { ouraTokenErrorMessage } from '../src/lib/oura';
import { isCalendarDate, localDate } from '../src/lib/dates';
import { buildLocalFallbackReply } from '../src/lib/coach-fallback';
import { identifyExperimentResultsQuestion, renderExperimentResults } from '../src/lib/coach-experiment-reply';
import { parseWhoopCsvExport } from '../src/lib/whoop';
import { parseCoachMarkdown } from '../src/lib/coach-markdown';
import { withSignupErrors } from '../src/lib/signup-fetch';
import type { Experiment, ExperimentLog, HealthObservation, HealthSource } from '../src/lib/types';

test('encryptJson and decryptJson round-trip credentials safely', () => {
  const secret = { access_token: 'tok_123', refresh_token: 'ref_456', auth_type: 'oauth2' };
  const enc = encryptJson(secret);
  assert.ok(enc.length > 20);
  assert.ok(!enc.includes('tok_123'));
  const dec = decryptJson<typeof secret>(enc);
  assert.deepEqual(dec, secret);
});

test('signOAuthState and verifyOAuthState validate provider, signature, and safe returnOrigin', () => {
  const state = signOAuthState({
    userId: 'user-1',
    provider: 'whoop',
    ts: Date.now(),
    returnOrigin: 'https://labofone.app',
  });
  const ok = verifyOAuthState(state, 'whoop');
  assert.equal(ok?.userId, 'user-1');
  assert.equal(ok?.returnOrigin, 'https://labofone.app');
  assert.equal(verifyOAuthState(state, 'oura'), null);
  assert.equal(verifyOAuthState(state + 'x', 'whoop'), null);

  assert.equal(
    sanitizeOAuthReturnOrigin('https://labofone.app', 'https://ouraapiplay.vercel.app'),
    'https://labofone.app'
  );
  assert.equal(
    sanitizeOAuthReturnOrigin('https://ouraapiplay.vercel.app', 'https://labofone.app'),
    'https://ouraapiplay.vercel.app'
  );
  assert.equal(
    sanitizeOAuthReturnOrigin('https://evil.example.com', 'https://ouraapiplay.vercel.app'),
    'https://ouraapiplay.vercel.app'
  );
  assert.equal(
    sanitizeOAuthReturnOrigin('https://custom.example.com', 'https://custom.example.com'),
    'https://custom.example.com'
  );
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
  assert.equal(withUtcStart.baselineDays, 2);
  assert.equal(withUtcStart.duringDays, 0);
  assert.equal(withUtcStart.metrics.find((m) => m.metric === 'energy_rating')?.baselineAvg, 7.5);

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
  assert.match(text, /2 log entries total/);
  assert.doesNotMatch(text, /delta vs pre-start/);
  assert.match(text, /AVERAGES FOR THE LAST 2 RECORDED DAYS \(2026-12-01 to 2026-12-05; fewer than 7 available; missing values excluded\):/);
  assert.match(text, /- Oura readiness: no data/);
});

test('coach context uses seven recorded dates and experiment replies match the dashboard', () => {
  const recoveries = [58, 52, 64, 49, 61, 67, 63, 10, 74, 79, 82, 71, 84, 81, 86];
  const energies = [6, 5, 7, 5, 6, 7, 6, 1, 8, 8, 9, 7, 9, 8, 9];
  const logs: ExperimentLog[] = recoveries.map((_, i) => ({
    id: String(i), user_id: 'u', experiment_id: 'e', adhered: i > 7,
    log_date: `2026-12-${String(i * 2 + 1).padStart(2, '0')}`,
    energy_level: energies[i], focus_level: null, mood_level: null,
    tags: [], note: '', created_at: '',
  }));
  const experiment: Experiment = {
    id: 'e', user_id: 'u', title: 'Caffeine cutoff and morning sunlight', hypothesis: '', protocol: '',
    target_metrics: ['recovery_score'], status: 'active', started_at: '2026-12-15',
    ended_at: null, notes: '', created_at: '', updated_at: '',
  };
  const daily = buildDailySummaries([], logs).map((day, i) => ({
    ...day,
    whoop_recovery: recoveries[i],
    oura_readiness: i > 7 ? 83 : 67,
    combined_sleep_hrs: i > 7 ? 7.7 : 6.8,
    combined_hrv: i === 8 ? null : i > 7 ? 70.5 : 53.4,
  }));
  const { text } = buildAiContextSummary(daily, [experiment], logs, [], [], getCoachCalendar('UTC'), []);
  assert.ok(text.includes([
    'AVERAGES FOR THE LAST 7 RECORDED DAYS (2026-12-17 to 2026-12-29; missing values excluded):',
    '- Energy: 8.3/10',
    '- Sleep: 7.7h',
    '- Whoop recovery: 79.6%',
    '- Oura readiness: 83/100',
    '- HRV: 70.5ms',
  ].join('\n')));
  const sameDay = computeExperimentImpact(experiment, daily, logs).deepStats?.sameDay;
  assert.ok(sameDay);
  assert.equal(sameDay.metrics[0].deltaVsPreStart, 20.4);
  const reply = renderExperimentResults(experiment, sameDay, [], logs);
  assert.doesNotMatch(reply, /demo data/);
  const demoLog = { ...logs[0], tags: ['sample'] };
  assert.match(renderExperimentResults(experiment, sameDay, [], [demoLog]), /based on demo data/);
  assert.match(renderExperimentResults(experiment, sameDay, [], [demoLog, logs[1]]), /both demo and non-demo data/);
  assert.match(reply, /Pre-start baseline: 7d · Adhered: 7d · Missed: 1d/);
  assert.match(reply, /shows associations, not cause and effect/);
  assert.match(reply, /cannot isolate the changes/);
  const table = parseCoachMarkdown(reply).find((block) => block.kind === 'table');
  assert.deepEqual(table?.rows, [['Whoop Recovery', '59.1%', '79.6%', '+20.4 pp']]);
  const fallback = buildLocalFallbackReply(daily, [experiment], logs, [], []);
  assert.match(fallback, /last 7 recorded days:\s+Energy: \*\*8\.3\/10\*\*/);
  assert.match(fallback, /Whoop Recovery: 79\.6% \(\+20\.4 pp vs pre-start\)/);

  assert.equal(identifyExperimentResultsQuestion(
    'Is my caffeine cutoff + morning sunlight experiment working?', [experiment]
  ).experiment, experiment);
  assert.equal(identifyExperimentResultsQuestion(
    'How much did my Whoop recovery change during the caffeine experiment compared with baseline?', [experiment]
  ).experiment, experiment);
  assert.equal(identifyExperimentResultsQuestion(
    'How is my active experiment affecting HRV?', [experiment]
  ).experiment, experiment);
  const completed: Experiment = { ...experiment, id: 'completed', title: 'Recovery trial', status: 'completed' };
  assert.equal(identifyExperimentResultsQuestion(
    'How is my active experiment affecting HRV and Whoop recovery?', [completed, experiment]
  ).experiment, experiment);
  assert.equal(identifyExperimentResultsQuestion(
    'What were the results of my current experiment for recovery?', [completed, experiment]
  ).experiment, experiment);
  assert.equal(identifyExperimentResultsQuestion(
    'Compare my next-day recovery with the baseline for my caffeine experiment', [experiment]
  ).lagDays, 1);
  assert.equal(identifyExperimentResultsQuestion(
    'What is my average energy over the last 7 days?', [experiment]
  ).isResultsQuestion, false);
  assert.equal(identifyExperimentResultsQuestion(
    'Suggest a new experiment to improve my afternoon energy', [experiment]
  ).isResultsQuestion, false);
  assert.equal(identifyExperimentResultsQuestion(
    'How did I set up my active experiment?', [experiment]
  ).isResultsQuestion, false);
  assert.equal(identifyExperimentResultsQuestion(
    'How is my current trial set up?', [experiment]
  ).isResultsQuestion, false);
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

test('coach fallback uses seven recorded days and describes limits and demo provenance', () => {
  const observations: HealthObservation[] = Array.from({ length: 14 }, (_, i) => ({
    id: String(i), user_id: 'u', source_id: null, provider: 'manual', domain: 'energy',
    metric_key: 'energy_rating', recorded_date: '2026-12-' + String(i + 1).padStart(2, '0'),
    observed_at: '', value_num: i < 7 ? 2 : 8, value_text: null, unit: '/10',
    confidence: 1, metadata: { sample: true }, external_id: null,
  }));
  const reply = buildLocalFallbackReply(buildDailySummaries(observations, []), [], [], observations, []);
  assert.match(reply, /limited mode/);
  assert.match(reply, /can’t interpret your specific question/);
  assert.match(reply, /demo data, not your real readings/);
  assert.match(reply, /No live Whoop or Oura source is connected/);
  const sampleLog: ExperimentLog = {
    id: 'demo', user_id: 'u', experiment_id: 'e', log_date: '2026-12-15', adhered: true,
    energy_level: 8, focus_level: null, mood_level: null, tags: ['sample'], note: '', created_at: '',
  };
  const demoExperiment: Experiment = {
    id: 'e', user_id: 'u', title: 'Demo', hypothesis: '', protocol: '',
    target_metrics: ['energy_rating'], status: 'active', started_at: '2026-12-15',
    ended_at: null, notes: '', created_at: '', updated_at: '',
  };
  const real = [{ ...observations[0], metadata: {} }];
  const mixed = buildLocalFallbackReply(buildDailySummaries(real, [sampleLog]), [demoExperiment], [sampleLog], real, []);
  assert.match(mixed, /both demo and non-demo/);
  assert.ok(mixed.includes('**Demo** (includes demo experiment logs)'));
  assert.match(reply, /last 7 recorded days:\s+Energy: \*\*8\/10\*\*/);
});

test('coach Markdown parses headings, lists, and comparison tables', () => {
  const blocks = parseCoachMarkdown([
    '### Comparison', '', '- **Whoop**', '- Oura', '', '3. Check again', '',
    '| Day | HRV |', '| --- | ---: |', '| Monday \\| Tuesday | 55 |', '', 'Not | a table',
  ].join('\n'));
  assert.deepEqual(blocks, [
    { kind: 'heading', level: 3, text: 'Comparison' },
    { kind: 'list', ordered: false, start: 1, items: ['**Whoop**', 'Oura'] },
    { kind: 'list', ordered: true, start: 3, items: ['Check again'] },
    { kind: 'table', header: ['Day', 'HRV'], rows: [['Monday | Tuesday', '55']] },
    { kind: 'text', text: '\nNot | a table' },
  ]);
});

test('coach Markdown ends tables before headings and lists containing pipes', () => {
  const blocks = parseCoachMarkdown('| Day | HRV |\n| --- | --- |\n| Monday | 55 |\n### Whoop | Oura\n- One | Two');
  assert.deepEqual(blocks.map((block) => block.kind), ['table', 'heading', 'list']);
});

test('Supabase signup preserves confirmation errors from JSON 500 responses', async () => {
  const url = 'https://health-lab.example';
  const auth = new GoTrueClient({
    url: url + '/auth/v1', persistSession: false, autoRefreshToken: false, skipAutoInitialize: true,
    fetch: withSignupErrors(url, async () => Response.json({
      error_code: 'unexpected_failure', msg: 'Error sending confirmation email',
    }, { status: 500 })),
  });
  const { error } = await auth.signUp({ email: 'tester@example.com', password: 'example-password' });
  assert.equal(error?.message, 'Error sending confirmation email');
  assert.equal(error?.status, 500);
});

test('Supabase signup keeps normal AuthApiError messages and provides a fallback for non-JSON errors', async () => {
  const url = 'https://health-lab.example';
  const responses = [
    Response.json({ msg: 'Password is too short' }, { status: 400 }),
    new Response('<html>Unavailable</html>', { status: 502 }),
  ];
  const auth = new GoTrueClient({
    url: url + '/auth/v1', persistSession: false, autoRefreshToken: false, skipAutoInitialize: true,
    fetch: withSignupErrors(url, async () => responses.shift()!),
  });
  const credentials = { email: 'tester@example.com', password: 'example-password' };
  const { error: validation } = await auth.signUp(credentials);
  assert.ok(validation instanceof AuthApiError);
  assert.equal(validation.message, 'Password is too short');
  const { error: gateway } = await auth.signUp(credentials);
  assert.equal(gateway?.message, 'Could not create your account. Please try again.');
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

const trial: Experiment = {
  id: 'walk', user_id: 'u', title: 'Lunch walk', hypothesis: '', protocol: '',
  target_metrics: ['energy_rating'], status: 'completed', started_at: '2026-12-02',
  ended_at: '2026-12-06', notes: '', created_at: '', updated_at: '',
};

function checkin(day: number, energy: number, adhered: boolean | null, hour = 18): ExperimentLog {
  const logDate = `2026-12-0${day}`;
  return {
    id: `${day}-${hour}`, user_id: 'u', experiment_id: adhered === null ? null : trial.id,
    log_date: logDate, adhered, energy_level: energy, focus_level: null, mood_level: null,
    tags: [], note: '', created_at: `${logDate}T${hour}:00:00Z`,
  };
}

test('skipped check-ins contribute only to baseline, even without a followed day', () => {
  const logs = [checkin(1, 3, null), checkin(2, 5, false), checkin(3, 7, false)];
  const impact = computeExperimentImpact(trial, buildDailySummaries([], logs), logs);
  assert.equal(impact.adheredDays, 0);
  assert.deepEqual(impact.metrics[0], {
    metric: 'energy_rating', label: 'Energy', unit: '/10',
    duringAvg: null, baselineAvg: 5, delta: null, sampleDays: 0,
  });
});

test('latest same-day check-in wins and out-of-window adherence is ignored', () => {
  const logs = [
    checkin(5, 2, false, 20), checkin(5, 10, true, 18),
    checkin(1, 3, true), checkin(2, 5, false), checkin(3, 7, false),
    checkin(4, 8, true), checkin(7, 10, true),
  ];
  const daily = buildDailySummaries([], logs);
  assert.deepEqual(buildDailySummaries([], [...logs].reverse()), daily);
  const impact = computeExperimentImpact(trial, daily, logs);
  assert.equal(impact.adheredDays, 1);
  assert.equal(impact.loggedDays, logs.length);
  assert.deepEqual(impact.metrics[0], {
    metric: 'energy_rating', label: 'Energy', unit: '/10',
    duringAvg: 8, baselineAvg: 4.3, delta: 3.8, sampleDays: 1,
  });
});

test('unlinked readings still support date-window comparison before any adherence is logged', () => {
  const logs = [checkin(1, 3, null), checkin(2, 5, null), checkin(3, 7, null), checkin(7, 9, null)];
  const impact = computeExperimentImpact(trial, buildDailySummaries([], logs), logs);
  assert.equal(impact.adheredDays, 0);
  assert.equal(impact.metrics[0].delta, 3);
  assert.equal(impact.metrics[0].sampleDays, 2);
});

test('experiment ratings come from the latest linked check-in rather than a later standalone entry', () => {
  const logs = [
    { ...checkin(1, 3, null), focus_level: 4 },
    { ...checkin(2, 4, true), focus_level: 2 },
    { ...checkin(2, 5, false, 19), focus_level: 6 },
    { ...checkin(2, 1, null, 20), focus_level: 1 },
    { ...checkin(3, 8, true), focus_level: 9 },
    { ...checkin(3, 2, null, 20), focus_level: 2 },
  ];
  const daily = buildDailySummaries([], logs);
  assert.deepEqual(daily.map((day) => [day.energy_level, day.focus_level]), [[3, 4], [1, 1], [2, 2]]);
  const impact = computeExperimentImpact(
    { ...trial, target_metrics: ['energy_rating', 'focus_rating'] },
    daily,
    logs
  );
  assert.equal(impact.adheredDays, 1);
  assert.deepEqual(
    impact.metrics.map(({ duringAvg, baselineAvg, delta }) => [duringAvg, baselineAvg, delta]),
    [[8, 4, 4], [9, 5, 4]]
  );
});

test('check-in dates must be real dates and default to the user’s calendar day', () => {
  assert.equal(isCalendarDate('2024-02-29'), true);
  assert.equal(isCalendarDate('2026-02-29'), false);
  assert.equal(isCalendarDate('2026-12-01T00:00:00Z'), false);
  const instant = new Date('2026-12-01T01:00:00Z');
  instant.getTimezoneOffset = () => 480;
  assert.equal(localDate(instant), '2026-11-30');
});

test('hasWearableData ignores check-in-only days', () => {
  const blank = buildDailySummaries([], []);
  assert.equal(hasWearableData(blank), false);
  const checkinOnly = buildDailySummaries([], [
    {
      id: 'l1', user_id: 'u', experiment_id: null, log_date: '2026-12-15', adhered: null,
      energy_level: 7, focus_level: 7, mood_level: 7, tags: [], note: '',
      created_at: '2026-12-15T18:00:00Z',
    },
  ]);
  assert.equal(checkinOnly.length, 1);
  assert.equal(hasWearableData(checkinOnly), false);
  assert.equal(hasWearableData([{ ...checkinOnly[0], oura_readiness: 80 }]), true);
  assert.equal(hasWearableData([{ ...checkinOnly[0], oura_activity_score: 70 }]), true);
  assert.equal(hasOuraData(checkinOnly), false);
  assert.equal(hasWhoopData(checkinOnly), false);
  assert.equal(hasOuraData([{ ...checkinOnly[0], whoop_recovery: 57 }]), false);
  assert.equal(hasWhoopData([{ ...checkinOnly[0], whoop_recovery: 57 }]), true);
  assert.equal(hasOuraData([{ ...checkinOnly[0], oura_readiness: 80 }]), true);
  assert.equal(hasWhoopData([{ ...checkinOnly[0], oura_readiness: 80 }]), false);
});

test('ouraTokenErrorMessage gives a readable message without upstream JSON', () => {
  const msg = ouraTokenErrorMessage(401);
  assert.match(msg, /invalid, expired, or revoked/);
  assert.ok(!msg.includes('{'));
  assert.match(ouraTokenErrorMessage(500), /HTTP 500/);
});

import { fetchAllPaginatedRows } from '../src/lib/experiment-records';

test('coach context states 14-day highs and lows with their dates', () => {
  const csv = [
    'Cycle start time,Recovery score %,Heart rate variability (ms),Wake onset',
    '2026-12-14 23:00:00,82,70,2026-12-15 07:00:00',
    '2026-12-13 23:00:00,40,73,2026-12-14 07:00:00',
    '2026-12-12 23:00:00,65,55,2026-12-13 07:00:00',
  ].join('\n');
  const obs = parseWhoopCsvExport(csv, 'u', null) as unknown as HealthObservation[];
  const { text } = buildAiContextSummary(buildDailySummaries(obs, []), [], [], [], [], getCoachCalendar('UTC'), obs);
  assert.ok(text.includes('Whoop recovery: high 82% on 2026-12-15, low 40% on 2026-12-14, average 62.3% over 3 days'));
  assert.ok(text.includes('HRV: high 73ms on 2026-12-14, low 55ms on 2026-12-13'));
});

test('fetchAllPaginatedRows walks past PostgREST 1000-row cap until a short page', async () => {
  const all = Array.from({ length: 1911 }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const rows = await fetchAllPaginatedRows<{ id: number }>(async (from, to) => {
    calls.push([from, to]);
    return { data: all.slice(from, to + 1), error: null };
  }, 1000);
  assert.equal(rows.length, 1911);
  assert.deepEqual(calls, [[0, 999], [1000, 1999]]);
});
