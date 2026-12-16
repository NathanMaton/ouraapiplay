import { formatExperimentDelta } from './n-of-1-stats';
import type { DeepExperimentStats } from './n-of-1-stats';
import type { Experiment, ExperimentLog, HealthObservation } from './types';

function normalized(text: string): string {
  return ` ${text.toLowerCase().replaceAll('+', ' plus ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

export function identifyExperimentResultsQuestion(message: string, experiments: Experiment[]) {
  const question = normalized(message);
  if (/\b(?:design|suggest|propose|plan|create|set up) (?:me )?(?:a|an|another|the next|my next)\b[^.!?]*\b(?:experiment|trial)\b/.test(message.toLowerCase())) {
    return { isResultsQuestion: false };
  }
  if (/\bhow (?:did i (?:set up|design|plan|configure)|(?:is|was) (?:my|the|this) (?:active |current )?(?:experiment|trial|protocol) (?:set up|designed|configured))\b/.test(question)) {
    return { isResultsQuestion: false };
  }

  const explicitlyActive = /\b(?:active|current) (?:experiment|trial|protocol)\b/.test(question);
  const active = experiments.filter((exp) => exp.status === 'active');
  const candidates = explicitlyActive ? active : experiments;
  const named = candidates.filter((exp) => exp.title.trim() && question.includes(normalized(exp.title)));
  const referencesExperiment = /\b(?:experiment|trial|protocol)\b/.test(question);
  const isResultsQuestion = (named.length > 0 || referencesExperiment)
    && /\b(?:result[s]?|baseline|adhered|change[ds]?|working|work|effective|effect|affect\w*|impact\w*|caus\w*|compar\w*|improv\w*|how is|how did)\b/.test(question);
  if (!isResultsQuestion) return { isResultsQuestion };

  const explicitlyGeneric = /\b(?:my|the|this|current|active) (?:active |current )?(?:experiment|trial|protocol)\b/.test(question);
  const partial = candidates.filter((exp) => normalized(exp.title).trim().split(' ')
    .some((word) => word.length >= 4 && !['experiment', 'trial', 'protocol', 'plus', 'with', 'daily', 'days'].includes(word)
      && question.includes(` ${word} `)));
  const experiment = named.length === 1
    ? named[0]
    : named.length === 0 && partial.length === 1
      ? partial[0]
      : named.length === 0 && partial.length === 0 && explicitlyGeneric && active.length === 1 ? active[0] : undefined;
  const lagDays = /\b(?:next day|next morning|lagged|1 day lag)\b/.test(question) ? 1 : 0;
  return { isResultsQuestion, experiment, lagDays } as const;
}

export function renderExperimentResults(
  experiment: Experiment,
  stats: DeepExperimentStats,
  observations: HealthObservation[],
  logs: ExperimentLog[],
): string {
  const duringLabel = stats.adherenceMode === 'logged' ? 'Adhered' : 'In-window (unlogged)';
  const value = (avg: number | null, unit: string) => avg === null ? '—' : `${avg}${unit}`;
  const sampleCount = observations.filter((o) => o.metadata?.sample === true).length
    + logs.filter((log) => log.tags?.includes('sample')).length;
  const provenance = sampleCount === 0 ? [] : [
    sampleCount === observations.length + logs.length
      ? 'These figures are based on demo data, not your real readings.'
      : 'The available records include both demo and non-demo data; these figures may mix them.',
    '',
  ];
  return [
    '### Dashboard figures',
    `**${experiment.title.replace(/\s+/g, ' ').trim()}** · ${stats.lagDays ? 'Next-day (+1d lag)' : 'Same-day'}`,
    `Pre-start baseline: ${stats.preStartDays}d · ${duringLabel}: ${stats.adheredDays}d · Missed: ${stats.missedDays}d`,
    '',
    ...provenance,
    `| Metric | Pre-start average | ${duringLabel} average | Change vs pre-start |`,
    '| --- | --- | --- | --- |',
    ...stats.metrics.map((m) => {
      const delta = m.deltaVsPreStart === null ? '—' : formatExperimentDelta(m.deltaVsPreStart, m.unit);
      return `| ${m.label} | ${value(m.preStartAvg, m.unit)} | ${value(m.adheredAvg, m.unit)} | ${delta} |`;
    }),
    '',
    'This uncontrolled, single-person comparison shows associations, not cause and effect. If you changed more than one thing at once, these results cannot isolate the changes or show whether any of them made a difference.',
  ].join('\n');
}
