import type { SupabaseClient } from '@supabase/supabase-js';

// Public, deterministic, synthetic fixtures. No account, token or database writes.
export const SAMPLE_MORNINGS = [
  { date: 'Jun 12', fullDate: 'June 12, 2026', usage: 7.3, ahi: 2.2, leak: 11.8, recovery: 74, hrv: 66, energy: 8 },
  { date: 'Jun 13', fullDate: 'June 13, 2026', usage: 7.5, ahi: 1.9, leak: 10.4, recovery: 79, hrv: 71, energy: 8 },
  { date: 'Jun 14', fullDate: 'June 14, 2026', usage: 7.7, ahi: 1.6, leak: 9.2, recovery: 82, hrv: 74, energy: 9 },
  { date: 'Jun 15', fullDate: 'June 15, 2026', usage: 7.0, ahi: 2.8, leak: 15.3, recovery: null, hrv: null, energy: 7 },
] as const;

export const SAMPLE_EXPERIMENT = {
  title: 'No caffeine after 1pm', baseline: [58, 52, 64, 49, 61, 67, 63],
  trial: [74, 79, 82, 71, 84, 81, 86], missed: 1, missing: 1,
} as const;

export const SAMPLE_REPORT_NIGHTS = Array.from({ length: 30 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 4, 17 + i)).toISOString().slice(0, 10);
  const morning = i >= 26 ? SAMPLE_MORNINGS[i - 26] : null;
  return { date, usage: morning?.usage ?? Number((6.1 + (i % 9) * 0.2).toFixed(1)),
    ahi: morning?.ahi ?? Number((1.5 + (i % 7) * 0.3).toFixed(1)),
    leak: morning?.leak ?? Number((8.2 + (i % 8) * 1.1).toFixed(1)),
    recovery: morning ? morning.recovery : 59 + (i % 10) * 3 };
});

function daysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export async function loadSampleDataForUser(admin: SupabaseClient, userId: string) {
  // Deterministic 14-day series showing a realistic N=1 experiment lift in days 0..6 vs baseline 7..13
  const rows: Array<{
    user_id: string;
    provider: string;
    domain: string;
    metric_key: string;
    recorded_date: string;
    observed_at: string;
    value_num: number;
    unit: string;
    metadata: Record<string, unknown>;
  }> = [];

  const pattern = [
    // Baseline week (older, days 13..7 ago): late caffeine, shorter sleep, lower HRV/energy
    { rec: 58, whrv: 54, wrhr: 58, strain: 13.4, wslp: 395, oready: 66, oslp: 68, oact: 76, ohrv: 52, energy: 6, focus: 6, mood: 6, adhered: false, note: 'Afternoon espresso at 3:30pm, wired at midnight' },
    { rec: 52, whrv: 49, wrhr: 60, strain: 15.1, wslp: 378, oready: 61, oslp: 63, oact: 81, ohrv: 47, energy: 5, focus: 5, mood: 6, adhered: false, note: 'Heavy lifting + late screens' },
    { rec: 64, whrv: 58, wrhr: 57, strain: 11.2, wslp: 420, oready: 72, oslp: 74, oact: 74, ohrv: 56, energy: 7, focus: 7, mood: 7, adhered: false, note: 'Better night, still had 2pm coffee' },
    { rec: 49, whrv: 46, wrhr: 61, strain: 16.0, wslp: 365, oready: 59, oslp: 60, oact: 84, ohrv: 45, energy: 5, focus: 5, mood: 5, adhered: false, note: '3pm crash, long desk block without breaks' },
    { rec: 61, whrv: 55, wrhr: 58, strain: 12.6, wslp: 412, oready: 69, oslp: 71, oact: 75, ohrv: 54, energy: 6, focus: 6, mood: 7, adhered: false, note: 'Steady morning, dipped after lunch' },
    { rec: 67, whrv: 60, wrhr: 56, strain: 10.4, wslp: 432, oready: 74, oslp: 76, oact: 72, ohrv: 58, energy: 7, focus: 7, mood: 7, adhered: false, note: 'Weekend recovery day' },
    { rec: 63, whrv: 57, wrhr: 57, strain: 12.1, wslp: 418, oready: 71, oslp: 72, oact: 78, ohrv: 56, energy: 6, focus: 7, mood: 7, adhered: false, note: 'Baseline wrap-up' },
    // Experiment week (days 6..0 ago): No caffeine after 1pm + morning sunlight walk
    { rec: 74, whrv: 66, wrhr: 55, strain: 12.8, wslp: 446, oready: 79, oslp: 82, oact: 80, ohrv: 64, energy: 8, focus: 8, mood: 8, adhered: true, note: 'Cut coffee at 12:30pm, fell asleep in 10 min' },
    { rec: 79, whrv: 71, wrhr: 54, strain: 14.2, wslp: 458, oready: 83, oslp: 85, oact: 83, ohrv: 69, energy: 8, focus: 9, mood: 8, adhered: true, note: 'Zero afternoon crash, deep work felt effortless' },
    { rec: 82, whrv: 74, wrhr: 53, strain: 13.5, wslp: 462, oready: 85, oslp: 86, oact: 82, ohrv: 72, energy: 9, focus: 9, mood: 9, adhered: true, note: 'Best HRV in two weeks' },
    { rec: 71, whrv: 63, wrhr: 56, strain: 15.8, wslp: 434, oready: 77, oslp: 79, oact: 86, ohrv: 61, energy: 7, focus: 8, mood: 8, adhered: true, note: 'Hard run + meetings, recovered well' },
    { rec: 84, whrv: 76, wrhr: 53, strain: 11.9, wslp: 470, oready: 87, oslp: 88, oact: 79, ohrv: 74, energy: 9, focus: 9, mood: 9, adhered: true, note: 'Morning 15m sunlight walk + early cutoff' },
    { rec: 81, whrv: 72, wrhr: 54, strain: 13.1, wslp: 454, oready: 84, oslp: 84, oact: 81, ohrv: 71, energy: 8, focus: 8, mood: 8, adhered: true, note: 'Consistent energy through 6pm' },
    { rec: 86, whrv: 78, wrhr: 52, strain: 12.4, wslp: 468, oready: 88, oslp: 89, oact: 82, ohrv: 76, energy: 9, focus: 9, mood: 9, adhered: true, note: 'Strong morning recovery and clear head' },
  ];

  // ResMed CPAP nights: [usage h, AHI, 95th pct leak L/min, median pressure, 95th pct pressure]
  const cpap: Array<[number, number, number, number, number]> = [
    [5.9, 4.6, 26.4, 10.1, 12.6], [5.4, 5.1, 28.9, 10.4, 12.9], [6.8, 3.2, 17.5, 9.6, 11.8], [5.1, 5.8, 31.2, 10.6, 13.1],
    [6.6, 3.6, 19.8, 9.8, 12.1], [7.1, 2.7, 14.2, 9.4, 11.6], [6.9, 3.1, 16.1, 9.5, 11.7],
    [7.3, 2.2, 11.8, 9.1, 11.2], [7.5, 1.9, 10.4, 9.0, 11.0], [7.7, 1.6, 9.2, 8.8, 10.9], [7.0, 2.8, 15.3, 9.3, 11.5],
    [7.8, 1.4, 8.6, 8.7, 10.8], [7.4, 1.8, 10.1, 8.9, 11.0], [7.7, 1.3, 8.1, 8.6, 10.7],
  ];

  const expStart = daysAgo(6);

  // Create sample experiment if not already present
  const { data: existingExps } = await admin
    .from('hl_experiments')
    .select('id, title')
    .eq('user_id', userId)
    .eq('title', 'No caffeine after 1pm + morning sunlight');

  let expId = existingExps?.[0]?.id as string | undefined;
  if (!expId) {
    const { data: insertedExp, error: expErr } = await admin
      .from('hl_experiments')
      .insert({
        user_id: userId,
        title: 'No caffeine after 1pm + morning sunlight',
        hypothesis: 'Cutting afternoon caffeine and getting 15m outdoor light before 9am will raise HRV, Whoop recovery, and afternoon energy.',
        protocol: 'Last coffee before 1:00pm; 15-minute outdoor walk within 45 min of waking.',
        target_metrics: ['energy_rating', 'recovery_score', 'readiness_score', 'hrv_ms', 'sleep_duration_min'],
        status: 'active',
        started_at: expStart,
        notes: 'Sample experiment loaded to demonstrate Before vs During metric deltas.',
      })
      .select('id')
      .single();
    if (expErr) throw expErr;
    expId = insertedExp.id;
  }

  const logRows: Array<Record<string, unknown>> = [];

  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i];
    const date = daysAgo(pattern.length - 1 - i);
    const observedAt = `${date}T08:00:00.000Z`;
    const meta = { sample: true };

    rows.push(
      { user_id: userId, provider: 'whoop', domain: 'recovery', metric_key: 'recovery_score', recorded_date: date, observed_at: observedAt, value_num: p.rec, unit: '%', metadata: meta },
      { user_id: userId, provider: 'whoop', domain: 'biometric', metric_key: 'hrv_ms', recorded_date: date, observed_at: observedAt, value_num: p.whrv, unit: 'ms', metadata: meta },
      { user_id: userId, provider: 'whoop', domain: 'biometric', metric_key: 'resting_hr_bpm', recorded_date: date, observed_at: observedAt, value_num: p.wrhr, unit: 'bpm', metadata: meta },
      { user_id: userId, provider: 'whoop', domain: 'strain', metric_key: 'strain_score', recorded_date: date, observed_at: observedAt, value_num: p.strain, unit: 'strain', metadata: meta },
      { user_id: userId, provider: 'whoop', domain: 'sleep', metric_key: 'sleep_duration_min', recorded_date: date, observed_at: observedAt, value_num: p.wslp, unit: 'min', metadata: meta },
      { user_id: userId, provider: 'oura', domain: 'recovery', metric_key: 'readiness_score', recorded_date: date, observed_at: observedAt, value_num: p.oready, unit: 'score', metadata: meta },
      { user_id: userId, provider: 'oura', domain: 'sleep', metric_key: 'sleep_score', recorded_date: date, observed_at: observedAt, value_num: p.oslp, unit: 'score', metadata: meta },
      { user_id: userId, provider: 'oura', domain: 'activity', metric_key: 'activity_score', recorded_date: date, observed_at: observedAt, value_num: p.oact, unit: 'score', metadata: meta },
      { user_id: userId, provider: 'oura', domain: 'biometric', metric_key: 'hrv_ms', recorded_date: date, observed_at: observedAt, value_num: p.ohrv, unit: 'ms', metadata: meta },
      { user_id: userId, provider: 'oura', domain: 'sleep', metric_key: 'sleep_duration_min', recorded_date: date, observed_at: observedAt, value_num: p.wslp + 8, unit: 'min', metadata: meta },
      { user_id: userId, provider: 'manual', domain: 'energy', metric_key: 'energy_rating', recorded_date: date, observed_at: observedAt, value_num: p.energy, unit: '/10', metadata: meta },
      { user_id: userId, provider: 'manual', domain: 'energy', metric_key: 'focus_rating', recorded_date: date, observed_at: observedAt, value_num: p.focus, unit: '/10', metadata: meta },
      { user_id: userId, provider: 'manual', domain: 'energy', metric_key: 'mood_rating', recorded_date: date, observed_at: observedAt, value_num: p.mood, unit: '/10', metadata: meta }
    );
    const [use, ahi, leak, press, press95] = cpap[i];
    const cpapMeta = { ...meta, import_format: 'resmed_sd' };
    rows.push(
      { user_id: userId, provider: 'cpap', domain: 'sleep', metric_key: 'usage_hours', recorded_date: date, observed_at: observedAt, value_num: use, unit: 'h', metadata: cpapMeta },
      { user_id: userId, provider: 'cpap', domain: 'sleep', metric_key: 'ahi_events_per_hr', recorded_date: date, observed_at: observedAt, value_num: ahi, unit: 'events/h', metadata: cpapMeta },
      { user_id: userId, provider: 'cpap', domain: 'sleep', metric_key: 'leak_95_l_min', recorded_date: date, observed_at: observedAt, value_num: leak, unit: 'L/min', metadata: cpapMeta },
      { user_id: userId, provider: 'cpap', domain: 'sleep', metric_key: 'pressure_median_cmh2o', recorded_date: date, observed_at: observedAt, value_num: press, unit: 'cmH2O', metadata: cpapMeta },
      { user_id: userId, provider: 'cpap', domain: 'sleep', metric_key: 'pressure_95_cmh2o', recorded_date: date, observed_at: observedAt, value_num: press95, unit: 'cmH2O', metadata: cpapMeta }
    );

    logRows.push({
      user_id: userId,
      experiment_id: expId,
      log_date: date,
      adhered: p.adhered,
      energy_level: p.energy,
      focus_level: p.focus,
      mood_level: p.mood,
      tags: ['sample'],
      note: p.note,
    });
  }

  const { error: obsErr } = await admin
    .from('hl_observations')
    .upsert(rows, { onConflict: 'user_id,provider,metric_key,observed_at' });
  if (obsErr) throw obsErr;

  // Replace previous sample logs for this user so button is idempotent
  await admin
    .from('hl_experiment_logs')
    .delete()
    .eq('user_id', userId)
    .contains('tags', ['sample']);

  const { error: logErr } = await admin.from('hl_experiment_logs').insert(logRows);
  if (logErr) throw logErr;

  // Add 1 sample passive workspace camera event to illustrate Phase 2 extensibility
  const today = daysAgo(0);
  await admin
    .from('hl_media_events')
    .delete()
    .eq('user_id', userId)
    .eq('storage_ref', 'sample://workspace-cam');

  await admin.from('hl_media_events').insert({
    user_id: userId,
    recorded_date: today,
    captured_at: `${today}T16:30:00.000Z`,
    event_type: 'desk_presence',
    summary: 'Sample passive workspace camera event: 2h15m continuous desk block, natural daylight 420 lux, posture score 84/100.',
    labels: ['sample', 'workspace_cam', 'daylight'],
    metrics: { posture_score: 84, desk_block_min: 135, ambient_lux: 420 },
    storage_ref: 'sample://workspace-cam',
  });

  return { observationsInserted: rows.length, logsInserted: logRows.length, experimentId: expId };
}

export async function clearSampleDataForUser(admin: SupabaseClient, userId: string) {
  await admin
    .from('hl_observations')
    .delete()
    .eq('user_id', userId)
    .contains('metadata', { sample: true });

  await admin
    .from('hl_experiment_logs')
    .delete()
    .eq('user_id', userId)
    .contains('tags', ['sample']);

  await admin
    .from('hl_media_events')
    .delete()
    .eq('user_id', userId)
    .eq('storage_ref', 'sample://workspace-cam');

  await admin
    .from('hl_experiments')
    .delete()
    .eq('user_id', userId)
    .eq('title', 'No caffeine after 1pm + morning sunlight');
}
