import type {
  ChatMessage,
  DailySummary,
  Experiment,
  ExperimentLog,
  HealthObservation,
  HealthSource,
  MediaEvent,
} from './types';

export interface AccountExportBundle {
  exported_at: string;
  version: string;
  user: {
    id: string;
    email: string | null;
  };
  sources: Array<Omit<HealthSource, 'config'> & { config: Record<string, unknown> }>;
  daily_summaries: DailySummary[];
  observations: HealthObservation[];
  experiments: Experiment[];
  experiment_logs: ExperimentLog[];
  chat_messages: ChatMessage[];
  media_events: MediaEvent[];
}

export function sanitizeSourcesForExport(sources: HealthSource[]): HealthSource[] {
  return sources.map((source) => {
    const safeConfig: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source.config || {})) {
      if (/token|secret|password|key|cookie|credential/i.test(key)) continue;
      safeConfig[key] = value;
    }
    return {
      ...source,
      config: safeConfig,
    };
  });
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (typeof value !== 'number' && FORMULA_PREFIX.test(str) && !PLAIN_NUMBER.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const DAILY_CSV_COLUMNS: Array<{ header: string; get: (d: DailySummary) => unknown }> = [
  { header: 'date', get: (d) => d.date },
  { header: 'whoop_recovery_pct', get: (d) => d.whoop_recovery },
  { header: 'whoop_hrv_ms', get: (d) => d.whoop_hrv },
  { header: 'whoop_rhr_bpm', get: (d) => d.whoop_rhr },
  { header: 'whoop_strain', get: (d) => d.whoop_strain },
  { header: 'whoop_sleep_min', get: (d) => d.whoop_sleep_min },
  { header: 'whoop_sleep_perf_pct', get: (d) => d.whoop_sleep_perf },
  { header: 'oura_readiness', get: (d) => d.oura_readiness },
  { header: 'oura_sleep_score', get: (d) => d.oura_sleep_score },
  { header: 'oura_activity_score', get: (d) => d.oura_activity_score },
  { header: 'oura_hrv_ms', get: (d) => d.oura_hrv },
  { header: 'oura_rhr_bpm', get: (d) => d.oura_rhr },
  { header: 'oura_sleep_min', get: (d) => d.oura_sleep_min },
  { header: 'combined_hrv_ms', get: (d) => d.combined_hrv },
  { header: 'combined_sleep_hrs', get: (d) => d.combined_sleep_hrs },
  { header: 'cpap_ahi_events_per_hr', get: (d) => d.cpap_ahi },
  { header: 'cpap_usage_hrs', get: (d) => d.cpap_usage_hrs },
  { header: 'cpap_leak_95_l_min', get: (d) => d.cpap_leak_95 },
  { header: 'cpap_pressure_median_cmh2o', get: (d) => d.cpap_pressure },
  { header: 'cpap_pressure_95_cmh2o', get: (d) => d.cpap_pressure_95 },
  { header: 'camera_posture_score', get: (d) => d.camera_posture },
  { header: 'camera_desk_min', get: (d) => d.camera_desk_min },
  { header: 'energy_level', get: (d) => d.energy_level },
  { header: 'focus_level', get: (d) => d.focus_level },
  { header: 'mood_level', get: (d) => d.mood_level },
  { header: 'note', get: (d) => d.note },
];

export function buildDailySummaryCsv(dailySummaries: DailySummary[]): string {
  const header = DAILY_CSV_COLUMNS.map((c) => c.header).join(',');
  const rows = dailySummaries.map((day) =>
    DAILY_CSV_COLUMNS.map((col) => csvEscape(col.get(day))).join(',')
  );
  return [header, ...rows].join('\n') + '\n';
}

export function buildObservationsCsv(observations: HealthObservation[]): string {
  const header = 'recorded_date,observed_at,provider,domain,metric_key,value_num,value_text,unit';
  const rows = observations.map((o) =>
    [
      o.recorded_date,
      o.observed_at,
      o.provider,
      o.domain,
      o.metric_key,
      o.value_num,
      o.value_text,
      o.unit,
    ]
      .map(csvEscape)
      .join(',')
  );
  return [header, ...rows].join('\n') + '\n';
}
