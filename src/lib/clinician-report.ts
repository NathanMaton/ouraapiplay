import type { DailySummary, Experiment, ExperimentLog } from './types';
import { computeDeepExperimentStats, type DeepExperimentStats } from './n-of-1-stats';

export interface ClinicianReportOptions {
  title?: string;
  windowDays: number;
  includeCpap: boolean;
  includeWearables: boolean;
  includeExperiments: boolean;
  includeNotes: boolean;
  generatedAt?: string;
  rawCpapUsageByDate?: Record<string, number>;
}

const CPAP_METRIC_KEYS = new Set([
  'ahi_events_per_hr',
  'usage_hours',
  'leak_95_l_min',
  'pressure_median_cmh2o',
]);

const WEARABLE_METRIC_KEYS = new Set([
  'recovery_score',
  'readiness_score',
  'hrv_ms',
  'sleep_duration_min',
  'sleep_score',
  'strain_score',
]);

function filterStatsForIncludedSections(
  stats: DeepExperimentStats,
  includeCpap: boolean,
  includeWearables: boolean
): DeepExperimentStats {
  return {
    ...stats,
    metrics: stats.metrics.filter((m) => {
      if (!includeCpap && CPAP_METRIC_KEYS.has(m.metric)) return false;
      if (!includeWearables && WEARABLE_METRIC_KEYS.has(m.metric)) return false;
      return true;
    }),
  };
}

export interface ClinicianCpapSummary {
  nightsRecorded: number;
  nightsOver4h: number;
  compliance4hPct: number | null;
  avgUsageHrs: number | null;
  avgAhi: number | null;
  maxAhi: number | null;
  avgLeak95: number | null;
  highLeakNights: number;
  avgPressure: number | null;
}

export interface ClinicianWearableSummary {
  daysRecorded: number;
  avgHrv: number | null;
  avgRhr: number | null;
  avgRecovery: number | null;
  avgReadiness: number | null;
  avgSleepHrs: number | null;
}

export interface ClinicianExperimentSummary {
  id: string;
  title: string;
  status: Experiment['status'];
  startedAt: string;
  endedAt: string | null;
  hypothesis: string;
  protocol: string;
  sameDay: DeepExperimentStats;
  lag1: DeepExperimentStats;
}

export interface ClinicianReportDay {
  date: string;
  cpapUsageHrs?: number | null;
  cpapAhi?: number | null;
  cpapLeak95?: number | null;
  cpapPressure?: number | null;
  hrv?: number | null;
  rhr?: number | null;
  recovery?: number | null;
  readiness?: number | null;
  sleepHrs?: number | null;
  note?: string | null;
}

export interface ClinicianReportSnapshot {
  version: 1;
  title: string;
  generatedAt: string;
  windowDays: number;
  startDate: string | null;
  endDate: string | null;
  includedSections: {
    cpap: boolean;
    wearables: boolean;
    experiments: boolean;
    notes: boolean;
  };
  cpap: ClinicianCpapSummary | null;
  wearables: ClinicianWearableSummary | null;
  experiments: ClinicianExperimentSummary[];
  dailyRows: ClinicianReportDay[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return round1(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function cutoffIsoDate(latestDate: string, windowDays: number): string {
  const dt = new Date(`${latestDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - Math.max(1, windowDays) + 1);
  return dt.toISOString().slice(0, 10);
}

export function buildClinicianReportSnapshot(
  dailySummaries: DailySummary[],
  experiments: Experiment[],
  logs: ExperimentLog[],
  options: ClinicianReportOptions
): ClinicianReportSnapshot {
  const windowDays = Math.min(365, Math.max(7, Math.floor(options.windowDays || 30)));
  const sorted = [...dailySummaries].sort((a, b) => a.date.localeCompare(b.date));
  const latestDate = sorted.length > 0 ? sorted[sorted.length - 1].date : null;
  const startCutoff = latestDate ? cutoffIsoDate(latestDate, windowDays) : null;
  const inWindow = startCutoff ? sorted.filter((d) => d.date >= startCutoff) : [];

  let cpap: ClinicianCpapSummary | null = null;
  if (options.includeCpap) {
    const cpapDays = inWindow.filter(
      (d) =>
        d.cpap_usage_hrs !== null ||
        d.cpap_ahi !== null ||
        d.cpap_leak_95 !== null ||
        d.cpap_pressure !== null
    );
    const usages = cpapDays
      .map((d) => {
        const raw = options.rawCpapUsageByDate?.[d.date];
        return raw !== undefined ? raw : d.cpap_usage_hrs;
      })
      .filter((v): v is number => v !== null && v !== undefined);
    const ahis = cpapDays.map((d) => d.cpap_ahi).filter((v): v is number => v !== null);
    const leaks = cpapDays.map((d) => d.cpap_leak_95).filter((v): v is number => v !== null);
    const pressures = cpapDays.map((d) => d.cpap_pressure).filter((v): v is number => v !== null);
    const nightsOver4h = usages.filter((u) => u >= 4).length;
    cpap = {
      nightsRecorded: cpapDays.length,
      nightsOver4h,
      compliance4hPct:
        usages.length > 0 ? Math.round((nightsOver4h / usages.length) * 100) : null,
      avgUsageHrs: avg(usages),
      avgAhi: avg(ahis),
      maxAhi: ahis.length > 0 ? round1(Math.max(...ahis)) : null,
      avgLeak95: avg(leaks),
      highLeakNights: leaks.filter((l) => l >= 24).length,
      avgPressure: avg(pressures),
    };
  }

  let wearables: ClinicianWearableSummary | null = null;
  if (options.includeWearables) {
    const wearableDays = inWindow.filter(
      (d) =>
        d.combined_hrv !== null ||
        d.whoop_recovery !== null ||
        d.oura_readiness !== null ||
        d.combined_sleep_hrs !== null ||
        d.whoop_rhr !== null ||
        d.oura_rhr !== null
    );
    const hrvs = wearableDays.map((d) => d.combined_hrv).filter((v): v is number => v !== null);
    const rhrs = wearableDays
      .map((d) => d.whoop_rhr ?? d.oura_rhr)
      .filter((v): v is number => v !== null);
    const recs = wearableDays.map((d) => d.whoop_recovery).filter((v): v is number => v !== null);
    const reads = wearableDays.map((d) => d.oura_readiness).filter((v): v is number => v !== null);
    const sleeps = wearableDays
      .map((d) => d.combined_sleep_hrs)
      .filter((v): v is number => v !== null);
    wearables = {
      daysRecorded: wearableDays.length,
      avgHrv: avg(hrvs),
      avgRhr: avg(rhrs),
      avgRecovery: avg(recs),
      avgReadiness: avg(reads),
      avgSleepHrs: avg(sleeps),
    };
  }

  const inWindowExperiments = experiments.filter((exp) => {
    if (startCutoff && exp.ended_at && exp.ended_at < startCutoff) return false;
    if (latestDate && exp.started_at > latestDate) return false;
    return true;
  });

  const inWindowLogs = startCutoff
    ? logs.filter((l) => l.log_date >= startCutoff && (!latestDate || l.log_date <= latestDate))
    : logs;

  const expSummaries: ClinicianExperimentSummary[] = options.includeExperiments
    ? inWindowExperiments.slice(0, 10).map((exp) => {
        const hasAnyLogsForExp = logs.some((l) => l.experiment_id === exp.id && l.adhered !== null);
        return {
          id: exp.id,
          title: exp.title,
          status: exp.status,
          startedAt: exp.started_at,
          endedAt: exp.ended_at,
          hypothesis: exp.hypothesis,
          protocol: exp.protocol,
          sameDay: filterStatsForIncludedSections(
            computeDeepExperimentStats(exp, inWindow, inWindowLogs, {
              lagDays: 0,
              allowWindowFallback: !hasAnyLogsForExp,
            }),
            options.includeCpap,
            options.includeWearables
          ),
          lag1: filterStatsForIncludedSections(
            computeDeepExperimentStats(exp, inWindow, inWindowLogs, {
              lagDays: 1,
              allowWindowFallback: !hasAnyLogsForExp,
            }),
            options.includeCpap,
            options.includeWearables
          ),
        };
      })
    : [];

  const dailyRows: ClinicianReportDay[] = inWindow
    .map((d) => {
      const row: ClinicianReportDay = { date: d.date };
      if (options.includeCpap) {
        row.cpapUsageHrs = d.cpap_usage_hrs;
        row.cpapAhi = d.cpap_ahi;
        row.cpapLeak95 = d.cpap_leak_95;
        row.cpapPressure = d.cpap_pressure;
      }
      if (options.includeWearables) {
        row.hrv = d.combined_hrv;
        row.rhr = d.whoop_rhr ?? d.oura_rhr;
        row.recovery = d.whoop_recovery;
        row.readiness = d.oura_readiness;
        row.sleepHrs = d.combined_sleep_hrs;
      }
      if (options.includeNotes) {
        row.note = d.note;
      }
      return row;
    })
    .filter((row) => {
      const { date: _date, ...rest } = row;
      return Object.values(rest).some((v) => v !== null && v !== undefined && v !== '');
    });

  return {
    version: 1,
    title: (options.title || 'Clinician Health Report').trim().slice(0, 120),
    generatedAt: options.generatedAt || new Date().toISOString(),
    windowDays,
    startDate: inWindow[0]?.date ?? null,
    endDate: inWindow[inWindow.length - 1]?.date ?? null,
    includedSections: {
      cpap: options.includeCpap,
      wearables: options.includeWearables,
      experiments: options.includeExperiments,
      notes: options.includeNotes,
    },
    cpap,
    wearables,
    experiments: expSummaries,
    dailyRows,
  };
}
