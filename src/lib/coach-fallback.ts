import { computeExperimentImpact, summarizeDailyMetrics } from './analytics';
import type { DailySummary, Experiment, ExperimentLog, HealthObservation, HealthSource } from './types';

export function buildLocalFallbackReply(
  dailySummaries: DailySummary[],
  experiments: Experiment[],
  logs: ExperimentLog[],
  observations: HealthObservation[],
  sources: HealthSource[]
): string {
  const lines = [
    'The coach is in limited mode. I can summarize recorded daily metrics and active experiments, but I can’t interpret your specific question, confirm exact times, or tell what caused a change.',
  ];
  const sampleCount = observations.filter((o) => o.metadata?.sample === true).length
    + logs.filter((log) => log.tags?.includes('sample')).length;
  if (sampleCount > 0) {
    lines.push(sampleCount === observations.length + logs.length
      ? 'The recorded data shown here is demo data, not your real readings.'
      : 'The available records include both demo and non-demo data; the summary may mix them.');
  } else if (observations.length > 0 || logs.length > 0) {
    lines.push('I found no records marked as demo data.');
  }
  const live = sources.filter((s) =>
    s.status === 'connected' && s.auth_type !== 'import' && (s.provider === 'whoop' || s.provider === 'oura'));
  lines.push(live.length > 0
    ? `Connected wearable sources: ${live.map((s) => s.display_name).join(', ')}.`
    : 'No live Whoop or Oura source is connected.');

  const recent = dailySummaries.slice(-7);
  if (recent.length === 0) {
    lines.push('No daily health data is available yet. Try an energy check-in or load sample data from Overview.');
    return lines.join('\n\n');
  }

  const stats = summarizeDailyMetrics(recent);
  const metrics: Array<[string, number | null, string]> = [
    ['Energy', stats.avgEnergy, '/10'],
    ['Whoop recovery', stats.avgWhoopRecovery, '%'],
    ['Oura readiness', stats.avgOuraReadiness, '/100'],
    ['HRV', stats.avgHrv, ' ms'],
    ['Sleep', stats.avgSleepHrs, ' hrs'],
    ['CPAP AHI', stats.avgCpapAhi, '/h'],
    ['CPAP use', stats.avgCpapUsageHrs, ' hrs'],
    ['CPAP leak (95%)', stats.avgCpapLeak95, ' L/min'],
  ];
  const summary = metrics.filter(([, value]) => value !== null)
    .map(([label, value, unit]) => `${label}: **${value}${unit}**`).join(' · ');
  if (summary) {
    lines.push(`Averages for your last ${recent.length} recorded ${recent.length === 1 ? 'day' : 'days'}:\n${summary}`);
  }
  const active = experiments.filter((exp) => exp.status === 'active');
  if (active.length > 0) {
    const readouts = active.map((exp) => {
      const impact = computeExperimentImpact(exp, dailySummaries, logs);
      const deltas = impact.metrics.filter((m) => m.duringAvg !== null).map((m) => {
        const delta = m.delta === null ? '' : ` (${m.delta >= 0 ? '+' : ''}${m.delta}${m.unit} vs baseline)`;
        return `${m.label}: ${m.duringAvg}${m.unit}${delta}`;
      });
      const demo = logs.some((log) => log.experiment_id === exp.id && log.tags?.includes('sample'));
      return `- **${exp.title}**${demo ? ' (includes demo experiment logs)' : ''}: ${deltas.join(', ') || 'Collecting more baseline/adherence days.'}`;
    });
    lines.push(`**Active experiment readouts:**\n${readouts.join('\n')}`);
  }
  return lines.join('\n\n');
}
