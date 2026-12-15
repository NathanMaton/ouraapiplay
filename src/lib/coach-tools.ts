import {
  SUMMARY_FIELD_GETTERS,
  compareMetricByCondition,
  computeDeepExperimentStats,
} from './n-of-1-stats';
import type { DailySummary, Experiment, ExperimentLog } from './types';

export interface CoachToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

const VALID_SUMMARY_METRICS = Object.keys(SUMMARY_FIELD_GETTERS);

export const COACH_TOOL_DEFINITIONS: CoachToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_metric_range',
      description:
        'Query one or more daily health metrics over any date window in the user history (beyond the 14-day default prompt window), returning daily rows plus min, max, mean, and count.',
      parameters: {
        type: 'object',
        properties: {
          metric: {
            type: 'string',
            enum: VALID_SUMMARY_METRICS,
            description: 'Metric field to query.',
          },
          start_date: {
            type: 'string',
            description: 'Inclusive YYYY-MM-DD start date (optional; defaults to earliest recorded date).',
          },
          end_date: {
            type: 'string',
            description: 'Inclusive YYYY-MM-DD end date (optional; defaults to latest recorded date).',
          },
          limit: {
            type: 'integer',
            description: 'Max daily points to return (default 60, max 180).',
          },
        },
        required: ['metric'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_experiment',
      description:
        'Run deep N-of-1 statistics on one of the user experiments, separating pre-start baseline from missed days and computing Hedges g effect size, 95% confidence interval, and optional 1-day lag.',
      parameters: {
        type: 'object',
        properties: {
          experiment_query: {
            type: 'string',
            description: 'Experiment ID or case-insensitive title substring.',
          },
          lag_days: {
            type: 'integer',
            enum: [0, 1],
            description: '0 for same-day outcomes, 1 for next-morning (+1 day) lagged outcomes.',
          },
        },
        required: ['experiment_query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_conditions',
      description:
        'Compare a target metric on days meeting a threshold condition vs days not meeting it (e.g. cpap_usage_hrs >= 6 vs < 6 on combined_hrv), with optional +1 day lag, 95% CI, and Hedges g.',
      parameters: {
        type: 'object',
        properties: {
          condition_metric: { type: 'string', enum: VALID_SUMMARY_METRICS },
          operator: { type: 'string', enum: ['>=', '>', '<=', '<'] },
          threshold: { type: 'number' },
          target_metric: { type: 'string', enum: VALID_SUMMARY_METRICS },
          lag_days: { type: 'integer', enum: [0, 1] },
        },
        required: ['condition_metric', 'operator', 'threshold', 'target_metric'],
      },
    },
  },
];

export function executeCoachTool(
  name: string,
  rawArgs: unknown,
  ctx: {
    dailySummaries: DailySummary[];
    experiments: Experiment[];
    logs: ExperimentLog[];
  }
): Record<string, unknown> {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

  if (name === 'get_metric_range') {
    const metric = String(args.metric || '');
    const getter = SUMMARY_FIELD_GETTERS[metric];
    if (!getter) {
      return { error: `Unknown metric "${metric}". Valid metrics: ${VALID_SUMMARY_METRICS.join(', ')}` };
    }
    const startDate = typeof args.start_date === 'string' ? args.start_date : null;
    const endDate = typeof args.end_date === 'string' ? args.end_date : null;
    const limit = Math.min(180, Math.max(1, Number(args.limit) || 60));

    const points = ctx.dailySummaries
      .filter((d) => (!startDate || d.date >= startDate) && (!endDate || d.date <= endDate))
      .map((d) => ({ date: d.date, value: getter(d) }))
      .filter((p): p is { date: string; value: number } => p.value !== null && Number.isFinite(p.value));

    const earliestLoaded = ctx.dailySummaries[0]?.date ?? null;
    const latestLoaded = ctx.dailySummaries[ctx.dailySummaries.length - 1]?.date ?? null;
    const truncatedByLoadedWindow = Boolean(startDate && earliestLoaded && startDate < earliestLoaded);

    if (points.length === 0) {
      return {
        metric,
        count: 0,
        points: [],
        loadedDateRange: { earliest: earliestLoaded, latest: latestLoaded },
        truncatedByLoadedWindow,
        note: truncatedByLoadedWindow
          ? `No recorded values in this date range (loaded history begins ${earliestLoaded}).`
          : 'No recorded values in this date range.',
      };
    }

    const mean = Math.round((points.reduce((a, b) => a + b.value, 0) / points.length) * 10) / 10;
    const high = points.reduce((a, b) => (b.value > a.value ? b : a));
    const low = points.reduce((a, b) => (b.value < a.value ? b : a));
    const trimmed = points.slice(-limit);

    return {
      metric,
      count: points.length,
      startDate: points[0].date,
      endDate: points[points.length - 1].date,
      loadedDateRange: { earliest: earliestLoaded, latest: latestLoaded },
      truncatedByLoadedWindow,
      mean,
      high,
      low,
      returnedCount: trimmed.length,
      points: trimmed,
    };
  }

  if (name === 'analyze_experiment') {
    const query = String(args.experiment_query || '').trim().toLowerCase();
    const lagDays: 0 | 1 = Number(args.lag_days) === 1 ? 1 : 0;
    const exp =
      ctx.experiments.find((e) => e.id.toLowerCase() === query) ||
      ctx.experiments.find((e) => e.title.trim().toLowerCase() === query) ||
      ctx.experiments.find((e) => e.title.toLowerCase().includes(query)) ||
      (query === '' ? ctx.experiments.find((e) => e.status === 'active') : undefined);

    if (!exp) {
      return {
        error: `No experiment matched "${args.experiment_query}". Available: ${ctx.experiments.map((e) => e.title).join(', ') || 'none'}.`,
      };
    }

    const deep = computeDeepExperimentStats(exp, ctx.dailySummaries, ctx.logs, { lagDays });
    return {
      experiment: {
        id: exp.id,
        title: exp.title,
        status: exp.status,
        started_at: exp.started_at,
        ended_at: exp.ended_at,
        hypothesis: exp.hypothesis,
        protocol: exp.protocol,
      },
      stats: deep,
    };
  }

  if (name === 'compare_conditions') {
    const conditionMetric = String(args.condition_metric || '');
    const targetMetric = String(args.target_metric || '');
    const operator = String(args.operator || '>=') as '>=' | '>' | '<=' | '<';
    const threshold = Number(args.threshold);
    const lagDays: 0 | 1 = Number(args.lag_days) === 1 ? 1 : 0;

    if (!['>=', '>', '<=', '<'].includes(operator) || !Number.isFinite(threshold)) {
      return { error: 'Invalid operator or threshold.' };
    }
    return {
      loadedDateRange: {
        earliest: ctx.dailySummaries[0]?.date ?? null,
        latest: ctx.dailySummaries[ctx.dailySummaries.length - 1]?.date ?? null,
      },
      comparison: compareMetricByCondition(ctx.dailySummaries, {
        conditionMetric,
        operator,
        threshold,
        targetMetric,
        lagDays,
      }),
    };
  }

  return { error: `Unknown tool "${name}"` };
}
