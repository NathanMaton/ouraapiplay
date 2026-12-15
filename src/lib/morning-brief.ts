import type { HealthTrackerDay } from './health-tracker';
import type { DailySummary, Experiment, ExperimentLog, HealthSource } from './types';

export interface SourceFreshness {
  provider: string;
  displayName: string;
  lastSyncedAt: string | null;
  ageHours: number | null;
  stale: boolean;
  lastError: string | null;
}

export interface MorningBrief {
  date: string | null;
  headline: string;
  recovery: {
    whoopRecovery: number | null;
    ouraReadiness: number | null;
    hrv: number | null;
    hrvDeltaVs7d: number | null;
    sleepHrs: number | null;
  };
  cpap: {
    date: string | null;
    ahi: number | null;
    usageHrs: number | null;
    leak95: number | null;
    pressure: number | null;
    goodSeal: boolean | null;
  } | null;
  latestWorkout: {
    date: string;
    summary: string;
  } | null;
  activeExperiments: Array<{
    id: string;
    title: string;
    checkedInToday: boolean;
  }>;
  freshness: SourceFreshness[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function shiftCalendarDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function buildMorningBrief(params: {
  dailySummaries: DailySummary[];
  sources: HealthSource[];
  experiments: Experiment[];
  logs: ExperimentLog[];
  healthTracker: HealthTrackerDay[] | null;
  today: string;
  nowMs?: number;
}): MorningBrief {
  const { dailySummaries, sources, experiments, logs, healthTracker, today } = params;
  const nowMs = params.nowMs ?? Date.now();

  const biometricDays = dailySummaries.filter(
    (d) =>
      d.whoop_recovery !== null ||
      d.oura_readiness !== null ||
      d.combined_hrv !== null ||
      d.combined_sleep_hrs !== null
  );
  const latest = biometricDays[biometricDays.length - 1] ?? null;
  const windowStart = latest ? shiftCalendarDate(latest.date, -7) : null;
  const recent7 =
    latest && windowStart
      ? dailySummaries.filter((d) => d.date >= windowStart && d.date < latest.date)
      : [];
  const hrvValues = recent7
    .map((d) => d.combined_hrv)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avg7Hrv =
    hrvValues.length >= 2 ? hrvValues.reduce((a, b) => a + b, 0) / hrvValues.length : null;
  const hrvDeltaVs7d =
    latest?.combined_hrv !== null && latest?.combined_hrv !== undefined && avg7Hrv !== null
      ? round1(latest.combined_hrv - avg7Hrv)
      : null;

  const cpapDays = dailySummaries.filter(
    (d) => d.cpap_ahi !== null || d.cpap_usage_hrs !== null
  );
  const latestCpap = cpapDays[cpapDays.length - 1] ?? null;

  const latestTrackerDay =
    healthTracker && healthTracker.length > 0 ? healthTracker[0] : null;
  const latestWorkout = latestTrackerDay
    ? (() => {
        const items: string[] = [];
        if (latestTrackerDay.workout?.type) {
          const mins = latestTrackerDay.workout.minutes ? ` (${latestTrackerDay.workout.minutes}m)` : '';
          items.push(`${latestTrackerDay.workout.type}${mins}`);
        }
        for (const w of latestTrackerDay.weights.slice(0, 2)) {
          items.push(`${w.exercise} ${w.pounds} lb`);
        }
        if (items.length === 0 && latestTrackerDay.completedExercises.length > 0) {
          items.push(...latestTrackerDay.completedExercises.slice(0, 2));
        }
        return {
          date: latestTrackerDay.date,
          summary: items.join(' · ') || 'Activity logged',
        };
      })()
    : null;

  const todayCheckedInExpIds = new Set(
    logs
      .filter((l) => l.log_date === today && l.experiment_id)
      .map((l) => l.experiment_id as string)
  );
  const activeExperiments = experiments
    .filter((e) => e.status === 'active' && e.started_at <= today)
    .map((e) => ({
      id: e.id,
      title: e.title,
      checkedInToday: todayCheckedInExpIds.has(e.id),
    }));

  const freshness: SourceFreshness[] = sources
    .filter((s) => s.status === 'connected')
    .map((s) => {
      const syncedMs = s.last_synced_at ? Date.parse(s.last_synced_at) : NaN;
      const ageHours = Number.isFinite(syncedMs)
        ? Math.max(0, round1((nowMs - syncedMs) / 3_600_000))
        : null;
      return {
        provider: s.provider,
        displayName: s.display_name,
        lastSyncedAt: s.last_synced_at,
        ageHours,
        stale: ageHours !== null ? ageHours > 26 : true,
        lastError: s.last_error,
      };
    });

  const parts: string[] = [];
  if (latest?.whoop_recovery !== null && latest?.whoop_recovery !== undefined) {
    parts.push(`WHOOP recovery ${latest.whoop_recovery}%`);
  }
  if (latest?.oura_readiness !== null && latest?.oura_readiness !== undefined) {
    parts.push(`Oura readiness ${latest.oura_readiness}`);
  }
  if (latest?.combined_sleep_hrs !== null && latest?.combined_sleep_hrs !== undefined) {
    parts.push(`${latest.combined_sleep_hrs}h sleep`);
  }
  if (latestCpap && latestCpap.cpap_ahi !== null) {
    parts.push(`CPAP AHI ${latestCpap.cpap_ahi}/h`);
  }
  const pendingExps = activeExperiments.filter((e) => !e.checkedInToday).length;
  if (pendingExps > 0) {
    parts.push(
      `${pendingExps} experiment check-in${pendingExps === 1 ? '' : 's'} open today`
    );
  }

  const headline =
    parts.length > 0
      ? parts.join(' · ')
      : 'Connect WHOOP, Oura, or upload ResMed CPAP data to generate your morning brief.';

  return {
    date: latest?.date ?? null,
    headline,
    recovery: {
      whoopRecovery: latest?.whoop_recovery ?? null,
      ouraReadiness: latest?.oura_readiness ?? null,
      hrv: latest?.combined_hrv ?? null,
      hrvDeltaVs7d,
      sleepHrs: latest?.combined_sleep_hrs ?? null,
    },
    cpap: latestCpap
      ? {
          date: latestCpap.date,
          ahi: latestCpap.cpap_ahi,
          usageHrs: latestCpap.cpap_usage_hrs,
          leak95: latestCpap.cpap_leak_95,
          pressure: latestCpap.cpap_pressure,
          goodSeal: latestCpap.cpap_leak_95 !== null ? latestCpap.cpap_leak_95 < 24 : null,
        }
      : null,
    latestWorkout,
    activeExperiments,
    freshness,
  };
}
