import type { DailySummary, Experiment, ExperimentLog } from './types';

export type EffectMagnitude = 'negligible' | 'small' | 'medium' | 'large';

export interface DeepMetricStat {
  metric: string;
  label: string;
  unit: string;
  adheredAvg: number | null;
  adheredCount: number;
  preStartAvg: number | null;
  preStartCount: number;
  missedAvg: number | null;
  missedCount: number;
  deltaVsPreStart: number | null;
  deltaVsMissed: number | null;
  ci95Low: number | null;
  ci95High: number | null;
  hedgesG: number | null;
  effectMagnitude: EffectMagnitude | null;
  notable: boolean;
}

export interface DeepExperimentStats {
  experimentId: string;
  lagDays: 0 | 1;
  adherenceMode: 'logged' | 'window_fallback';
  preStartDays: number;
  adheredDays: number;
  missedDays: number;
  metrics: DeepMetricStat[];
}

export interface ConditionComparisonResult {
  conditionMetric: string;
  operator: '>=' | '>' | '<=' | '<';
  threshold: number;
  targetMetric: string;
  lagDays: 0 | 1;
  metAvg: number | null;
  metCount: number;
  unmetAvg: number | null;
  unmetCount: number;
  delta: number | null;
  ci95Low: number | null;
  ci95High: number | null;
  hedgesG: number | null;
  effectMagnitude: EffectMagnitude | null;
  notable: boolean;
}

const METRIC_EXTRACTORS: Record<
  string,
  { label: string; unit: string; get: (d: DailySummary, checkin?: ExperimentLog) => number | null }
> = {
  energy_rating: { label: 'Energy', unit: '/10', get: (d, log) => (log ? log.energy_level : d.energy_level) },
  focus_rating: { label: 'Focus', unit: '/10', get: (d, log) => (log ? log.focus_level : d.focus_level) },
  mood_rating: { label: 'Mood', unit: '/10', get: (d, log) => (log ? log.mood_level : d.mood_level) },
  recovery_score: { label: 'Whoop Recovery', unit: '%', get: (d) => d.whoop_recovery },
  readiness_score: { label: 'Oura Readiness', unit: '/100', get: (d) => d.oura_readiness },
  hrv_ms: { label: 'HRV', unit: 'ms', get: (d) => d.combined_hrv },
  sleep_duration_min: { label: 'Sleep', unit: 'hrs', get: (d) => d.combined_sleep_hrs },
  sleep_score: { label: 'Oura Sleep', unit: '/100', get: (d) => d.oura_sleep_score },
  strain_score: { label: 'Whoop Strain', unit: '', get: (d) => d.whoop_strain },
  ahi_events_per_hr: { label: 'CPAP AHI', unit: '/h', get: (d) => d.cpap_ahi },
  usage_hours: { label: 'CPAP Usage', unit: 'h', get: (d) => d.cpap_usage_hrs },
  leak_95_l_min: { label: 'CPAP Leak 95%', unit: ' L/min', get: (d) => d.cpap_leak_95 },
  pressure_median_cmh2o: { label: 'CPAP Pressure', unit: ' cmH2O', get: (d) => d.cpap_pressure },
};

// Two-tailed 95% Student-t critical values for df = 1..30; >=30 uses 1.96
const T_CRIT_95: Record<number, number> = {
  1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
  6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
  11: 2.201, 12: 2.179, 13: 2.160, 14: 2.145, 15: 2.131,
  16: 2.120, 17: 2.110, 18: 2.101, 19: 2.093, 20: 2.086,
  21: 2.080, 22: 2.074, 23: 2.069, 24: 2.064, 25: 2.060,
  26: 2.056, 27: 2.052, 28: 2.048, 29: 2.045, 30: 2.042,
};

function tCritical95(df: number): number {
  const rounded = Math.max(1, Math.floor(df));
  return rounded <= 30 ? T_CRIT_95[rounded] : 1.96;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function formatExperimentDelta(delta: number, unit: string): string {
  return `${delta >= 0 ? '+' : ''}${delta}${unit === '%' ? ' pp' : unit}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function shiftCalendarDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function sampleStats(nums: number[]): { n: number; mean: number; variance: number } | null {
  if (nums.length === 0) return null;
  const n = nums.length;
  const mean = nums.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { n, mean, variance: 0 };
  const sumSq = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { n, mean, variance: sumSq / (n - 1) };
}

function classifyEffect(g: number): EffectMagnitude {
  const abs = Math.abs(g);
  if (abs < 0.2) return 'negligible';
  if (abs < 0.5) return 'small';
  if (abs < 0.8) return 'medium';
  return 'large';
}

export function compareTwoGroups(treatment: number[], control: number[]) {
  const t = sampleStats(treatment);
  const c = sampleStats(control);
  if (!t || !c) {
    return {
      delta: null,
      ci95Low: null,
      ci95High: null,
      hedgesG: null,
      effectMagnitude: null as EffectMagnitude | null,
      notable: false,
    };
  }

  const diff = t.mean - c.mean;
  const delta = round1(diff);

  let ci95Low: number | null = null;
  let ci95High: number | null = null;
  let hedgesG: number | null = null;
  let effectMagnitude: EffectMagnitude | null = null;

  if (t.n >= 2 && c.n >= 2) {
    const seSq = t.variance / t.n + c.variance / c.n;
    const se = Math.sqrt(seSq);
    if (se > 0) {
      const dfNum = seSq * seSq;
      const dfDen =
        (t.variance / t.n) ** 2 / (t.n - 1) + (c.variance / c.n) ** 2 / (c.n - 1);
      const df = dfDen > 0 ? dfNum / dfDen : t.n + c.n - 2;
      const margin = tCritical95(df) * se;
      ci95Low = round1(diff - margin);
      ci95High = round1(diff + margin);
    }

    const pooledVar =
      ((t.n - 1) * t.variance + (c.n - 1) * c.variance) / (t.n + c.n - 2);
    const pooledSd = Math.sqrt(pooledVar);
    if (pooledSd > 0) {
      const cohensD = diff / pooledSd;
      const dfTotal = t.n + c.n - 2;
      const correction = dfTotal > 1 ? 1 - 3 / (4 * dfTotal - 1) : 1;
      hedgesG = round2(cohensD * correction);
      effectMagnitude = classifyEffect(hedgesG);
    }
  }

  const notable =
    t.n >= 3 &&
    c.n >= 3 &&
    ci95Low !== null &&
    ci95High !== null &&
    (ci95Low > 0 || ci95High < 0);

  return { delta, ci95Low, ci95High, hedgesG, effectMagnitude, notable };
}

function oldestCheckinFirst(a: ExperimentLog, b: ExperimentLog): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
}

export function computeDeepExperimentStats(
  experiment: Experiment,
  dailySummaries: DailySummary[],
  logs: ExperimentLog[],
  options: { lagDays?: 0 | 1; allowWindowFallback?: boolean } = {}
): DeepExperimentStats {
  const lagDays: 0 | 1 = options.lagDays === 1 ? 1 : 0;
  const allowWindowFallback = options.allowWindowFallback !== false;
  const endDate = experiment.ended_at || '9999-12-31';
  const inWindow = (date: string) => date >= experiment.started_at && date <= endDate;

  const summaryByDate = new Map<string, DailySummary>(dailySummaries.map((d) => [d.date, d]));
  const checkinsByDate = new Map<string, ExperimentLog>();
  const expLogs = logs.filter((log) => log.experiment_id === experiment.id);
  for (const log of [...expLogs].sort(oldestCheckinFirst)) {
    if (inWindow(log.log_date)) checkinsByDate.set(log.log_date, log);
  }
  const checkins = Array.from(checkinsByDate.values());
  const adheredDates = new Set(checkins.filter((l) => l.adhered === true).map((l) => l.log_date));
  const missedDates = new Set(checkins.filter((l) => l.adhered === false).map((l) => l.log_date));

  const windowRows = dailySummaries.filter((d) => inWindow(d.date));
  const adheredSourceDates = checkins.length
    ? Array.from(adheredDates).sort()
    : allowWindowFallback && windowRows.length >= 2
      ? windowRows.map((d) => d.date)
      : [];
  const missedSourceDates = Array.from(missedDates).sort();

  const resolveRows = (dates: string[]): DailySummary[] => {
    const out: DailySummary[] = [];
    for (const date of dates) {
      const targetDate = lagDays === 1 ? shiftCalendarDate(date, 1) : date;
      const row = summaryByDate.get(targetDate);
      if (row) out.push(row);
    }
    return out;
  };

  const preStartRows = dailySummaries.filter((d) => d.date < experiment.started_at);
  const adheredRows = resolveRows(adheredSourceDates);
  const missedRows = resolveRows(missedSourceDates);

  const targetKeys =
    experiment.target_metrics && experiment.target_metrics.length > 0
      ? experiment.target_metrics
      : ['energy_rating', 'recovery_score', 'hrv_ms'];

  const metrics: DeepMetricStat[] = targetKeys.map((key) => {
    const def = METRIC_EXTRACTORS[key] || { label: key, unit: '', get: () => null };
    const getVal = (day: DailySummary) =>
      def.get(day, lagDays === 0 ? checkinsByDate.get(day.date) : undefined);

    const extractValid = (rows: DailySummary[]) =>
      rows.map(getVal).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    const adheredVals = extractValid(adheredRows);
    const preStartVals = extractValid(preStartRows);
    const missedVals = extractValid(missedRows);

    const adheredRawMean = adheredVals.length
      ? adheredVals.reduce((a, b) => a + b, 0) / adheredVals.length
      : null;
    const preStartRawMean = preStartVals.length
      ? preStartVals.reduce((a, b) => a + b, 0) / preStartVals.length
      : null;
    const missedRawMean = missedVals.length
      ? missedVals.reduce((a, b) => a + b, 0) / missedVals.length
      : null;

    const adheredMean = adheredRawMean !== null ? round1(adheredRawMean) : null;
    const preStartMean = preStartRawMean !== null ? round1(preStartRawMean) : null;
    const missedMean = missedRawMean !== null ? round1(missedRawMean) : null;

    const vsPre = compareTwoGroups(adheredVals, preStartVals);
    const deltaVsMissed =
      adheredRawMean !== null && missedRawMean !== null
        ? round1(adheredRawMean - missedRawMean)
        : null;

    return {
      metric: key,
      label: def.label,
      unit: def.unit,
      adheredAvg: adheredMean,
      adheredCount: adheredVals.length,
      preStartAvg: preStartMean,
      preStartCount: preStartVals.length,
      missedAvg: missedMean,
      missedCount: missedVals.length,
      deltaVsPreStart: vsPre.delta,
      deltaVsMissed,
      ci95Low: vsPre.ci95Low,
      ci95High: vsPre.ci95High,
      hedgesG: vsPre.hedgesG,
      effectMagnitude: vsPre.effectMagnitude,
      notable: vsPre.notable,
    };
  });

  return {
    experimentId: experiment.id,
    lagDays,
    adherenceMode: checkins.length > 0 ? 'logged' : 'window_fallback',
    preStartDays: preStartRows.length,
    adheredDays: adheredRows.length,
    missedDays: missedRows.length,
    metrics,
  };
}

export const SUMMARY_FIELD_GETTERS: Record<string, (d: DailySummary) => number | null> = {
  whoop_recovery: (d) => d.whoop_recovery,
  whoop_hrv: (d) => d.whoop_hrv,
  whoop_rhr: (d) => d.whoop_rhr,
  whoop_strain: (d) => d.whoop_strain,
  oura_readiness: (d) => d.oura_readiness,
  oura_sleep_score: (d) => d.oura_sleep_score,
  combined_hrv: (d) => d.combined_hrv,
  combined_sleep_hrs: (d) => d.combined_sleep_hrs,
  cpap_ahi: (d) => d.cpap_ahi,
  cpap_usage_hrs: (d) => d.cpap_usage_hrs,
  cpap_leak_95: (d) => d.cpap_leak_95,
  cpap_pressure: (d) => d.cpap_pressure,
  energy_level: (d) => d.energy_level,
  focus_level: (d) => d.focus_level,
  mood_level: (d) => d.mood_level,
};

export function compareMetricByCondition(
  dailySummaries: DailySummary[],
  params: {
    conditionMetric: string;
    operator: '>=' | '>' | '<=' | '<';
    threshold: number;
    targetMetric: string;
    lagDays?: 0 | 1;
  }
): ConditionComparisonResult {
  const condGet = SUMMARY_FIELD_GETTERS[params.conditionMetric];
  const targetGet = SUMMARY_FIELD_GETTERS[params.targetMetric];
  const lagDays: 0 | 1 = params.lagDays === 1 ? 1 : 0;

  if (!condGet || !targetGet) {
    return {
      ...params,
      lagDays,
      metAvg: null,
      metCount: 0,
      unmetAvg: null,
      unmetCount: 0,
      delta: null,
      ci95Low: null,
      ci95High: null,
      hedgesG: null,
      effectMagnitude: null,
      notable: false,
    };
  }

  const byDate = new Map(dailySummaries.map((d) => [d.date, d]));
  const metVals: number[] = [];
  const unmetVals: number[] = [];

  for (const day of dailySummaries) {
    const condVal = condGet(day);
    if (condVal === null || !Number.isFinite(condVal)) continue;
    const targetDay = lagDays === 1 ? byDate.get(shiftCalendarDate(day.date, 1)) : day;
    if (!targetDay) continue;
    const targetVal = targetGet(targetDay);
    if (targetVal === null || !Number.isFinite(targetVal)) continue;

    const matches =
      params.operator === '>='
        ? condVal >= params.threshold
        : params.operator === '>'
          ? condVal > params.threshold
          : params.operator === '<='
            ? condVal <= params.threshold
            : condVal < params.threshold;

    if (matches) metVals.push(targetVal);
    else unmetVals.push(targetVal);
  }

  const metAvg = metVals.length ? round1(metVals.reduce((a, b) => a + b, 0) / metVals.length) : null;
  const unmetAvg = unmetVals.length
    ? round1(unmetVals.reduce((a, b) => a + b, 0) / unmetVals.length)
    : null;
  const stats = compareTwoGroups(metVals, unmetVals);

  return {
    conditionMetric: params.conditionMetric,
    operator: params.operator,
    threshold: params.threshold,
    targetMetric: params.targetMetric,
    lagDays,
    metAvg,
    metCount: metVals.length,
    unmetAvg,
    unmetCount: unmetVals.length,
    delta: stats.delta,
    ci95Low: stats.ci95Low,
    ci95High: stats.ci95High,
    hedgesG: stats.hedgesG,
    effectMagnitude: stats.effectMagnitude,
    notable: stats.notable,
  };
}
