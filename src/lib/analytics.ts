import { computeDeepExperimentStats } from './n-of-1-stats';
import type {
  DailySummary,
  Experiment,
  ExperimentImpact,
  ExperimentLog,
  HealthObservation,
  HealthSource,
  MediaEvent,
  MetricDelta,
} from './types';

export function hasWhoopData(summaries: DailySummary[]): boolean {
  return summaries.some((d) =>
    Object.entries(d).some(([key, value]) => key.startsWith('whoop_') && value !== null)
  );
}

export function hasOuraData(summaries: DailySummary[]): boolean {
  return summaries.some((d) =>
    Object.entries(d).some(([key, value]) => key.startsWith('oura_') && value !== null)
  );
}

export function hasWearableData(summaries: DailySummary[]): boolean {
  return (
    hasWhoopData(summaries) ||
    hasOuraData(summaries) ||
    summaries.some((d) => Object.entries(d).some(([key, value]) => key.startsWith('cpap_') && value !== null))
  );
}

function mean(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function roundMetric(value: number): number {
  return Math.round(value * 10) / 10;
}

function avg(nums: Array<number | null | undefined>): number | null {
  const value = mean(nums);
  return value === null ? null : roundMetric(value);
}

function oldestCheckinFirst(a: ExperimentLog, b: ExperimentLog): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}

export function summarizeDailyMetrics(days: DailySummary[]) {
  return {
    avgEnergy: avg(days.map((d) => d.energy_level)),
    avgWhoopRecovery: avg(days.map((d) => d.whoop_recovery)),
    avgOuraReadiness: avg(days.map((d) => d.oura_readiness)),
    avgHrv: avg(days.map((d) => d.combined_hrv)),
    avgSleepHrs: avg(days.map((d) => d.combined_sleep_hrs)),
    avgCpapAhi: avg(days.map((d) => d.cpap_ahi)),
    avgCpapUsageHrs: avg(days.map((d) => d.cpap_usage_hrs)),
    avgCpapLeak95: avg(days.map((d) => d.cpap_leak_95)),
    avgCpapPressure: avg(days.map((d) => d.cpap_pressure)),
  };
}

export function buildDailySummaries(
  observations: HealthObservation[],
  logs: ExperimentLog[]
): DailySummary[] {
  const byDate = new Map<string, DailySummary>();

  const getOrCreate = (date: string): DailySummary => {
    let row = byDate.get(date);
    if (!row) {
      row = {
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
      };
      byDate.set(date, row);
    }
    return row;
  };

  for (const obs of observations) {
    if (obs.value_num === null || !Number.isFinite(obs.value_num)) continue;
    const row = getOrCreate(obs.recorded_date);
    const key = `${obs.provider}:${obs.metric_key}`;
    switch (key) {
      case 'whoop:recovery_score':
        row.whoop_recovery = Math.round(obs.value_num);
        break;
      case 'whoop:hrv_ms':
        row.whoop_hrv = Math.round(obs.value_num * 10) / 10;
        break;
      case 'whoop:resting_hr_bpm':
        row.whoop_rhr = Math.round(obs.value_num);
        break;
      case 'whoop:strain_score':
        row.whoop_strain = Math.round(obs.value_num * 10) / 10;
        break;
      case 'whoop:sleep_duration_min':
        row.whoop_sleep_min = Math.round(obs.value_num);
        break;
      case 'whoop:sleep_performance_pct':
        row.whoop_sleep_perf = Math.round(obs.value_num);
        break;
      case 'oura:readiness_score':
        row.oura_readiness = Math.round(obs.value_num);
        break;
      case 'oura:sleep_score':
        row.oura_sleep_score = Math.round(obs.value_num);
        break;
      case 'oura:activity_score':
        row.oura_activity_score = Math.round(obs.value_num);
        break;
      case 'oura:hrv_ms':
        row.oura_hrv = Math.round(obs.value_num * 10) / 10;
        break;
      case 'oura:resting_hr_bpm':
        row.oura_rhr = Math.round(obs.value_num);
        break;
      case 'oura:sleep_duration_min':
        row.oura_sleep_min = Math.round(obs.value_num);
        break;
      case 'manual:energy_rating':
        row.energy_level = Math.round(obs.value_num * 10) / 10;
        break;
      case 'manual:focus_rating':
        row.focus_level = Math.round(obs.value_num * 10) / 10;
        break;
      case 'manual:mood_rating':
        row.mood_level = Math.round(obs.value_num * 10) / 10;
        break;
      case 'camera:workspace_posture_score':
        row.camera_posture = Math.round(obs.value_num);
        break;
      case 'camera:desk_presence_min':
        row.camera_desk_min = Math.round(obs.value_num);
        break;
      case 'cpap:ahi_events_per_hr':
        row.cpap_ahi = Math.round(obs.value_num * 10) / 10;
        break;
      case 'cpap:usage_hours':
        row.cpap_usage_hrs = Math.round(obs.value_num * 10) / 10;
        break;
      case 'cpap:leak_95_l_min':
        row.cpap_leak_95 = Math.round(obs.value_num * 10) / 10;
        break;
      case 'cpap:pressure_median_cmh2o':
        row.cpap_pressure = Math.round(obs.value_num * 10) / 10;
        break;
      case 'cpap:pressure_95_cmh2o':
        row.cpap_pressure_95 = Math.round(obs.value_num * 10) / 10;
        break;
      default:
        break;
    }
  }

  for (const log of [...logs].sort(oldestCheckinFirst)) {
    const row = getOrCreate(log.log_date);
    if (log.energy_level !== null) row.energy_level = log.energy_level;
    if (log.focus_level !== null) row.focus_level = log.focus_level;
    if (log.mood_level !== null) row.mood_level = log.mood_level;
    if (log.note) row.note = log.note;
  }

  const rows = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  for (const row of rows) {
    row.combined_hrv = avg([row.whoop_hrv, row.oura_hrv]);
    const sleepMin = avg([row.whoop_sleep_min, row.oura_sleep_min]);
    row.combined_sleep_hrs = sleepMin !== null ? Math.round((sleepMin / 60) * 10) / 10 : null;
  }
  return rows;
}

const METRIC_EXTRACTORS: Record<
  string,
  { label: string; unit: string; get: (d: DailySummary, checkin?: ExperimentLog) => number | null }
> = {
  energy_rating: { label: 'Energy', unit: '/10', get: (d, log) => log ? log.energy_level : d.energy_level },
  focus_rating: { label: 'Focus', unit: '/10', get: (d, log) => log ? log.focus_level : d.focus_level },
  recovery_score: { label: 'Whoop Recovery', unit: '%', get: (d) => d.whoop_recovery },
  readiness_score: { label: 'Oura Readiness', unit: '/100', get: (d) => d.oura_readiness },
  hrv_ms: { label: 'HRV', unit: 'ms', get: (d) => d.combined_hrv },
  sleep_duration_min: { label: 'Sleep', unit: 'hrs', get: (d) => d.combined_sleep_hrs },
  sleep_score: { label: 'Oura Sleep', unit: '/100', get: (d) => d.oura_sleep_score },
  strain_score: { label: 'Whoop Strain', unit: '', get: (d) => d.whoop_strain },
  ahi_events_per_hr: { label: 'CPAP AHI', unit: '/h', get: (d) => d.cpap_ahi },
  usage_hours: { label: 'CPAP Usage', unit: 'h', get: (d) => d.cpap_usage_hrs },
};

export function computeExperimentImpact(
  experiment: Experiment,
  dailySummaries: DailySummary[],
  logs: ExperimentLog[]
): ExperimentImpact {
  const endDate = experiment.ended_at || '9999-12-31';
  const inWindow = (date: string) => date >= experiment.started_at && date <= endDate;
  const checkinsByDate = new Map<string, ExperimentLog>();
  const expLogs = logs.filter((log) => log.experiment_id === experiment.id);
  for (const log of expLogs.sort(oldestCheckinFirst)) {
    if (inWindow(log.log_date)) checkinsByDate.set(log.log_date, log);
  }
  const checkins = Array.from(checkinsByDate.values());
  const adheredDates = new Set(checkins.filter((l) => l.adhered === true).map((l) => l.log_date));
  const nonAdheredDates = new Set(checkins.filter((l) => l.adhered === false).map((l) => l.log_date));

  const windowRows = dailySummaries.filter((d) => inWindow(d.date));
  const duringRows = checkins.length
    ? windowRows.filter((d) => adheredDates.has(d.date))
    : windowRows.length >= 2 ? windowRows : [];
  const baselineRows = dailySummaries.filter(
    (d) => d.date < experiment.started_at || nonAdheredDates.has(d.date)
  );

  const targetKeys =
    experiment.target_metrics && experiment.target_metrics.length > 0
      ? experiment.target_metrics
      : ['energy_rating', 'recovery_score', 'hrv_ms'];

  const metrics: MetricDelta[] = targetKeys.map((key) => {
    const def = METRIC_EXTRACTORS[key] || {
      label: key,
      unit: '',
      get: () => null,
    };
    const getValue = (day: DailySummary) => def.get(day, checkinsByDate.get(day.date));
    const duringVals = duringRows.map(getValue);
    const baselineVals = baselineRows.map(getValue);
    const duringMean = mean(duringVals);
    const baselineMean = mean(baselineVals);
    const delta =
      duringMean !== null && baselineMean !== null
        ? roundMetric(duringMean - baselineMean)
        : null;
    return {
      metric: key,
      label: def.label,
      unit: def.unit,
      duringAvg: duringMean === null ? null : roundMetric(duringMean),
      baselineAvg: baselineMean === null ? null : roundMetric(baselineMean),
      delta,
      sampleDays: duringVals.filter((v) => v !== null).length,
    };
  });

  return {
    experimentId: experiment.id,
    adheredDays: adheredDates.size,
    loggedDays: expLogs.length,
    baselineDays: baselineRows.length,
    duringDays: duringRows.length,
    metrics,
    deepStats: {
      sameDay: computeDeepExperimentStats(experiment, dailySummaries, logs, { lagDays: 0 }),
      lag1: computeDeepExperimentStats(experiment, dailySummaries, logs, { lagDays: 1 }),
    },
  };
}

export function getCoachCalendar(timeZone: unknown, now = new Date()) {
  let zone = 'UTC';
  let today = now.toISOString().slice(0, 10);
  if (typeof timeZone === 'string' && timeZone) {
    try {
      const formatter = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      });
      const parts = formatter.formatToParts(now);
      const part = (type: string) => parts.find((p) => p.type === type)?.value;
      today = `${part('year')}-${part('month')}-${part('day')}`;
      zone = formatter.resolvedOptions().timeZone;
    } catch {
      // Keep the UTC date for unsupported time zones.
    }
  }
  const previous = new Date(`${today}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return { today, yesterday: previous.toISOString().slice(0, 10), timeZone: zone };
}

export function buildAiContextSummary(
  dailySummaries: DailySummary[],
  experiments: Experiment[],
  logs: ExperimentLog[],
  sources: HealthSource[],
  mediaEvents: MediaEvent[],
  calendar: ReturnType<typeof getCoachCalendar>,
  observations: HealthObservation[]
): { text: string; stats: Record<string, unknown> } {
  const recent = dailySummaries.slice(-14);
  const lines: string[] = [];

  const connected = sources.filter((s) => s.status === 'connected');
  const sampleCount = observations.filter((o) => o.metadata?.sample === true).length;
  lines.push(`CURRENT LOCAL DATE: ${calendar.today} (${calendar.timeZone}); yesterday: ${calendar.yesterday}.`);
  lines.push(`OBSERVATION PROVENANCE: ${sampleCount} demo/sample and ${observations.length - sampleCount} non-demo observations. Non-demo observations may include manual entries.`);
  lines.push(`CONNECTED DATA SOURCES: ${connected.length} connected, including ${connected.filter((s) => s.category === 'wearable' && s.auth_type !== 'import').length} live wearable sources.`);
  if (sources.length === 0) {
    lines.push('- None connected yet (user may be using manual check-ins or sample data).');
  } else {
    for (const s of sources) {
      lines.push(
        `- ${s.display_name} (${s.provider}, ${s.category}): ${s.auth_type === 'import' ? 'file import (not live)' : s.status}${
          s.last_synced_at ? `, last synced ${s.last_synced_at.slice(0, 16)}` : ''
        }`
      );
    }
  }

  lines.push('\nRECENT DAILY HEALTH DATA (up to 14 recorded dates, chronological; daily aggregates, no intraday metric timestamps):');
  if (recent.length === 0) {
    lines.push('- No daily observations logged yet.');
  } else {
    for (const d of recent) {
      const parts: string[] = [d.date];
      if (d.whoop_recovery !== null) parts.push(`WhoopRec=${d.whoop_recovery}%`);
      if (d.oura_readiness !== null) parts.push(`OuraReady=${d.oura_readiness}`);
      if (d.combined_hrv !== null) parts.push(`HRV=${d.combined_hrv}ms`);
      if (d.whoop_rhr !== null || d.oura_rhr !== null) {
        parts.push(`RHR=${d.whoop_rhr ?? d.oura_rhr}bpm`);
      }
      if (d.combined_sleep_hrs !== null) parts.push(`Sleep=${d.combined_sleep_hrs}h`);
      if (d.whoop_strain !== null) parts.push(`Strain=${d.whoop_strain}`);
      if (d.energy_level !== null) parts.push(`Energy=${d.energy_level}/10`);
      if (d.focus_level !== null) parts.push(`Focus=${d.focus_level}/10`);
      if (d.cpap_usage_hrs !== null) parts.push(`CPAPUse=${d.cpap_usage_hrs}h`);
      if (d.cpap_ahi !== null) parts.push(`CPAP_AHI=${d.cpap_ahi}/h`);
      if (d.cpap_leak_95 !== null) parts.push(`CPAPLeak95=${d.cpap_leak_95}L/min`);
      if (d.cpap_pressure !== null) parts.push(`CPAPPressure=${d.cpap_pressure}cmH2O`);
      if (d.camera_posture !== null) parts.push(`Posture=${d.camera_posture}`);
      if (d.note) parts.push(`Note="${d.note}"`);
      lines.push(`- ${parts.join(' | ')}`);
    }

    const ranges: Array<[string, string, (d: DailySummary) => number | null]> = [
      ['Whoop recovery', '%', (d) => d.whoop_recovery],
      ['Oura readiness', '', (d) => d.oura_readiness],
      ['HRV', 'ms', (d) => d.combined_hrv],
      ['Resting HR', 'bpm', (d) => d.whoop_rhr ?? d.oura_rhr],
      ['Sleep', 'h', (d) => d.combined_sleep_hrs],
      ['Whoop strain', '', (d) => d.whoop_strain],
      ['Energy', '/10', (d) => d.energy_level],
      ['Focus', '/10', (d) => d.focus_level],
      ['CPAP AHI', ' events/h', (d) => d.cpap_ahi],
      ['CPAP usage', 'h', (d) => d.cpap_usage_hrs],
      ['CPAP mask leak (95th pct)', ' L/min', (d) => d.cpap_leak_95],
      ['CPAP median pressure', ' cmH2O', (d) => d.cpap_pressure],
    ];
    const rangeLines: string[] = [];
    for (const [label, unit, get] of ranges) {
      const points = recent
        .map((d) => ({ date: d.date, v: get(d) }))
        .filter((p): p is { date: string; v: number } => p.v !== null);
      if (points.length === 0) continue;
      const high = points.reduce((a, b) => (b.v > a.v ? b : a));
      const low = points.reduce((a, b) => (b.v < a.v ? b : a));
      rangeLines.push(
        `- ${label}: high ${high.v}${unit} on ${high.date}, low ${low.v}${unit} on ${low.date}, average ${avg(points.map((p) => p.v))}${unit} over ${points.length} days`
      );
    }
    if (rangeLines.length > 0) {
      lines.push('\nRANGES OVER THESE DATES (authoritative highs, lows and averages):');
      lines.push(...rangeLines);
    }

    const lastSeven = recent.slice(-7);
    const averages = summarizeDailyMetrics(lastSeven);
    const metrics: Array<[string, number | null, string]> = [
      ['Energy', averages.avgEnergy, '/10'],
      ['Sleep', averages.avgSleepHrs, 'h'],
      ['Whoop recovery', averages.avgWhoopRecovery, '%'],
      ['Oura readiness', averages.avgOuraReadiness, '/100'],
      ['HRV', averages.avgHrv, 'ms'],
    ];
    const daysLabel = `${lastSeven.length} RECORDED ${lastSeven.length === 1 ? 'DAY' : 'DAYS'}`;
    const availability = lastSeven.length < 7 ? 'fewer than 7 available; ' : '';
    lines.push(`\nAVERAGES FOR THE LAST ${daysLabel} (${lastSeven[0].date} to ${lastSeven[lastSeven.length - 1].date}; ${availability}missing values excluded):`);
    lines.push(...metrics.map(([label, value, unit]) =>
      `- ${label}: ${value === null ? 'no data' : `${value}${unit}`}`
    ));
  }

  if (recent.some((d) => d.cpap_usage_hrs !== null || d.cpap_ahi !== null)) {
    lines.push(
      '\nCPAP NOTES: CPAP nights are dated by the wake-up morning, the same date as that night\'s Whoop/Oura sleep. AHI is the machine-estimated apnea-hypopnea index (events/h); usage is mask-on hours; leak is the 95th percentile leak in L/min (ResMed treats under 24 L/min as a good seal); pressure is median mask pressure. myAir imports carry no pressure.'
    );
  }

  lines.push('\nEXPERIMENTS:');
  if (experiments.length === 0) {
    lines.push('- No experiments created yet.');
  } else {
    for (const exp of experiments) {
      const impact = computeDeepExperimentStats(exp, dailySummaries, logs, { lagDays: 0 });
      const loggedDays = logs.filter((log) => log.experiment_id === exp.id).length;
      const duringLabel = impact.adherenceMode === 'logged' ? 'adhered' : 'in-window (unlogged)';
      const metricSummary = impact.metrics
        .map((m) => {
          const baseline = m.preStartAvg === null ? 'no data' : `${m.preStartAvg}${m.unit}`;
          const during = m.adheredAvg === null ? 'no data' : `${m.adheredAvg}${m.unit}`;
          const deltaStr =
            m.deltaVsPreStart === null
              ? 'no data'
              : `${m.deltaVsPreStart >= 0 ? '+' : ''}${m.deltaVsPreStart}${m.unit === '%' ? ' pp' : m.unit}`;
          return `${m.label}: baseline=${baseline}, during=${during}, delta vs pre-start=${deltaStr}`;
        })
        .join(', ');
      lines.push(
        `- [${exp.status.toUpperCase()}] "${exp.title}" (started ${exp.started_at}${
          exp.ended_at ? `, ended ${exp.ended_at}` : ''
        }): Hypothesis: ${exp.hypothesis || 'n/a'}. Protocol: ${exp.protocol || 'n/a'}. ${loggedDays} log entries total. Dashboard same-day comparison: ${impact.preStartDays} pre-start baseline days, ${impact.adheredDays} ${duringLabel} days, ${impact.missedDays} missed days. ${metricSummary}`
      );
    }
  }

  if (mediaEvents.length > 0) {
    lines.push('\nPASSIVE WORKSPACE / CAMERA EVENTS (latest 5):');
    for (const ev of mediaEvents.slice(0, 5)) {
      lines.push(`- ${ev.captured_at.slice(0, 16)} [${ev.event_type}]: ${ev.summary}`);
    }
  }

  const stats = {
    daysInContext: recent.length,
    activeExperiments: experiments.filter((e) => e.status === 'active').length,
    connectedSources: sources.filter((s) => s.status === 'connected').map((s) => s.provider),
    ...summarizeDailyMetrics(recent),
  };

  return { text: lines.join('\n'), stats };
}
