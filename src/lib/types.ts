export type SourceProvider = 'whoop' | 'oura' | 'camera' | 'garmin' | 'manual' | string;
export type SourceCategory = 'wearable' | 'sleep_therapy' | 'passive_camera' | 'environment' | 'manual';
export type SourceStatus = 'connected' | 'disconnected' | 'error' | 'planned';

export interface HealthSource {
  id: string;
  user_id: string;
  provider: SourceProvider;
  category: SourceCategory;
  display_name: string;
  status: SourceStatus;
  auth_type: string;
  external_user_id: string | null;
  config: Record<string, unknown>;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface HealthObservation {
  id: string;
  user_id: string;
  source_id: string | null;
  provider: SourceProvider;
  domain: string;
  metric_key: string;
  recorded_date: string; // YYYY-MM-DD
  observed_at: string; // ISO
  value_num: number | null;
  value_text: string | null;
  unit: string | null;
  confidence: number | null;
  metadata: Record<string, unknown>;
  external_id: string | null;
}

export interface MediaEvent {
  id: string;
  user_id: string;
  source_id: string | null;
  captured_at: string;
  recorded_date: string;
  event_type: string;
  summary: string;
  labels: string[];
  metrics: Record<string, number | string>;
  storage_ref: string | null;
}

export interface Experiment {
  id: string;
  user_id: string;
  title: string;
  hypothesis: string;
  protocol: string;
  target_metrics: string[];
  status: 'active' | 'paused' | 'completed';
  started_at: string;
  ended_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ExperimentLog {
  id: string;
  user_id: string;
  experiment_id: string | null;
  log_date: string;
  adhered: boolean | null;
  energy_level: number | null;
  focus_level: number | null;
  mood_level: number | null;
  tags: string[];
  note: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  context_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface DailySummary {
  date: string;
  whoop_recovery: number | null;
  whoop_hrv: number | null;
  whoop_rhr: number | null;
  whoop_strain: number | null;
  whoop_sleep_min: number | null;
  whoop_sleep_perf: number | null;
  oura_readiness: number | null;
  oura_sleep_score: number | null;
  oura_activity_score: number | null;
  oura_hrv: number | null;
  oura_rhr: number | null;
  oura_sleep_min: number | null;
  energy_level: number | null;
  focus_level: number | null;
  mood_level: number | null;
  combined_hrv: number | null;
  combined_sleep_hrs: number | null;
  camera_posture: number | null;
  camera_desk_min: number | null;
  cpap_ahi: number | null;
  cpap_usage_hrs: number | null;
  cpap_leak_95: number | null;
  cpap_pressure: number | null;
  cpap_pressure_95: number | null;
  note: string | null;
}

export interface MetricDelta {
  metric: string;
  label: string;
  unit: string;
  duringAvg: number | null;
  baselineAvg: number | null;
  delta: number | null;
  sampleDays: number;
}

import type { DeepExperimentStats } from './n-of-1-stats';

export interface ExperimentImpact {
  experimentId: string;
  adheredDays: number;
  loggedDays: number;
  baselineDays: number;
  duringDays: number;
  metrics: MetricDelta[];
  deepStats?: {
    sameDay: DeepExperimentStats;
    lag1: DeepExperimentStats;
  };
}
