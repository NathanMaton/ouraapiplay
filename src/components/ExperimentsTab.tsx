'use client';

import { useState } from 'react';
import { FlaskConical, Plus, Pause, Play, CheckCircle2, Trash2 } from 'lucide-react';
import { localDate } from '@/lib/dates';
import type { Experiment, ExperimentImpact } from '@/lib/types';

interface ExperimentsTabProps {
  experiments: Experiment[];
  impacts: ExperimentImpact[];
  onCreate: (payload: {
    title: string;
    hypothesis: string;
    protocol: string;
    target_metrics: string[];
    started_at: string;
  }) => Promise<void>;
  onUpdateStatus: (id: string, status: 'active' | 'paused' | 'completed') => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const METRIC_OPTIONS = [
  { key: 'energy_rating', label: 'Energy (/10)' },
  { key: 'focus_rating', label: 'Focus (/10)' },
  { key: 'recovery_score', label: 'Whoop Recovery (%)' },
  { key: 'readiness_score', label: 'Oura Readiness' },
  { key: 'hrv_ms', label: 'HRV (ms)' },
  { key: 'sleep_duration_min', label: 'Sleep (hrs)' },
  { key: 'ahi_events_per_hr', label: 'CPAP AHI (/h)' },
  { key: 'usage_hours', label: 'CPAP Usage (hrs)' },
];

export function ExperimentsTab({
  experiments,
  impacts,
  onCreate,
  onUpdateStatus,
  onDelete,
}: ExperimentsTabProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [protocol, setProtocol] = useState('');
  const [startedAt, setStartedAt] = useState(localDate);
  const [targetMetrics, setTargetMetrics] = useState<string[]>([
    'energy_rating',
    'recovery_score',
    'hrv_ms',
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [lagByExp, setLagByExp] = useState<Record<string, 0 | 1>>({});
  const [error, setError] = useState<string | null>(null);

  const impactMap = new Map(impacts.map((i) => [i.experimentId, i]));

  function toggleMetric(key: string) {
    setTargetMetrics((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || targetMetrics.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        title: title.trim(),
        hypothesis: hypothesis.trim(),
        protocol: protocol.trim(),
        target_metrics: targetMetrics,
        started_at: startedAt,
      });
      setTitle('');
      setHypothesis('');
      setProtocol('');
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create experiment');
    } finally {
      setSubmitting(false);
    }
  }

  async function updateExperiment(action: () => Promise<void>) {
    setUpdating(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update experiment');
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">N=1 Personal Experiments</h2>
          <p className="text-xs text-slate-400">
            Track protocols and automatically compare Whoop, Oura, and energy metrics against your baseline.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          disabled={submitting}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
        >
          <Plus className="w-4 h-4" />
          New Experiment
        </button>
      </div>

      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-[#11161f] border border-emerald-500/30 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="experiment-title" className="block text-xs font-medium text-slate-300 mb-1">
                Experiment title
              </label>
              <input
                id="experiment-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. No caffeine after 1pm"
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="experiment-start" className="block text-xs font-medium text-slate-300 mb-1">Start date</label>
              <input
                id="experiment-start"
                type="date"
                required
                value={startedAt}
                onChange={(e) => setStartedAt(e.target.value)}
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Hypothesis</label>
              <textarea
                rows={2}
                value={hypothesis}
                onChange={(e) => setHypothesis(e.target.value)}
                placeholder="What do you expect to improve and why?"
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Daily protocol</label>
              <textarea
                rows={2}
                value={protocol}
                onChange={(e) => setProtocol(e.target.value)}
                placeholder="Exact daily rule to follow..."
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">Target metrics</label>
            <div className="flex flex-wrap gap-2">
              {METRIC_OPTIONS.map((opt) => {
                const active = targetMetrics.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleMetric(opt.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-[#0a0d12] border-[#242e40] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {targetMetrics.length === 0 && (
              <p className="mt-2 text-xs text-slate-400">Select at least one target metric.</p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl bg-[#171e2b] text-slate-300 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim() || targetMetrics.length === 0}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Start Experiment'}
            </button>
          </div>
        </form>
      )}

      {experiments.length === 0 ? (
        <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-10 text-center space-y-2">
          <FlaskConical className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-sm font-medium text-slate-300">No experiments yet</div>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Create your first N=1 experiment (e.g. caffeine cutoff, morning sunlight, magnesium before bed, standing desk blocks) and Lab of One will track its impact automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {experiments.map((exp) => {
            const impact = impactMap.get(exp.id);
            return (
              <div
                key={exp.id}
                className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">{exp.title}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                          exp.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : exp.status === 'paused'
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-slate-700/50 text-slate-300 border border-slate-600'
                        }`}
                      >
                        {exp.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Started {exp.started_at}
                      {exp.ended_at ? ` · Ended ${exp.ended_at}` : ''}
                      {impact ? ` · ${impact.adheredDays} adhered day${impact.adheredDays === 1 ? '' : 's'}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {exp.status === 'active' ? (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => updateExperiment(() => onUpdateStatus(exp.id, 'paused'))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171e2b] hover:bg-[#1f293b] text-xs text-slate-300"
                      >
                        <Pause className="w-3 h-3" /> Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => updateExperiment(() => onUpdateStatus(exp.id, 'active'))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171e2b] hover:bg-[#1f293b] text-xs text-slate-300"
                      >
                        <Play className="w-3 h-3" /> Resume
                      </button>
                    )}
                    {exp.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => updateExperiment(() => onUpdateStatus(exp.id, 'completed'))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-xs text-emerald-300"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Complete
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updating}
                      aria-expanded={confirmDelete === exp.id}
                      onClick={() => setConfirmDelete(confirmDelete === exp.id ? null : exp.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete experiment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {confirmDelete === exp.id && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 space-y-2">
                    <p className="text-xs text-rose-200">
                      Delete &quot;{exp.title}&quot;? Your check-ins will stay in your timeline.
                    </p>
                    <div className="flex gap-2">
                      <button type="button" disabled={updating} onClick={() => setConfirmDelete(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171e2b] text-xs text-slate-300">
                        Cancel
                      </button>
                      <button type="button" disabled={updating} onClick={() => updateExperiment(async () => {
                        await onDelete(exp.id);
                        setConfirmDelete(null);
                      })} className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 text-xs text-rose-200">
                        Confirm delete
                      </button>
                    </div>
                  </div>
                )}

                {(exp.hypothesis || exp.protocol) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {exp.hypothesis && (
                      <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                          Hypothesis
                        </div>
                        <div className="text-slate-300">{exp.hypothesis}</div>
                      </div>
                    )}
                    {exp.protocol && (
                      <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                          Protocol
                        </div>
                        <div className="text-slate-300">{exp.protocol}</div>
                      </div>
                    )}
                  </div>
                )}

                {impact && (() => {
                  const lag = lagByExp[exp.id] ?? 0;
                  const deep = lag === 1 ? impact.deepStats?.lag1 : impact.deepStats?.sameDay;
                  return (
                    <div className="space-y-3">
                      {impact.deepStats && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>
                              Pre-start baseline: <strong className="text-slate-200">{deep?.preStartDays ?? 0}d</strong>
                            </span>
                            <span>·</span>
                            <span>
                              {deep?.adherenceMode === 'window_fallback' ? 'In-window (unlogged): ' : 'Adhered: '}
                              <strong className="text-emerald-300">{deep?.adheredDays ?? 0}d</strong>
                            </span>
                            <span>·</span>
                            <span>
                              Missed: <strong className="text-amber-300">{deep?.missedDays ?? 0}d</strong>
                            </span>
                          </div>
                          <div className="inline-flex rounded-lg bg-[#0a0d12] border border-[#242e40] p-0.5">
                            <button
                              type="button"
                              onClick={() => setLagByExp((p) => ({ ...p, [exp.id]: 0 }))}
                              className={`px-2 py-0.5 rounded-md text-[11px] transition ${
                                lag === 0 ? 'bg-emerald-500/20 text-emerald-300 font-medium' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Same-day
                            </button>
                            <button
                              type="button"
                              onClick={() => setLagByExp((p) => ({ ...p, [exp.id]: 1 }))}
                              className={`px-2 py-0.5 rounded-md text-[11px] transition ${
                                lag === 1 ? 'bg-emerald-500/20 text-emerald-300 font-medium' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Next-day (+1d lag)
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {deep
                          ? deep.metrics.map((m) => (
                              <div
                                key={m.metric}
                                className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-400">{m.label}</span>
                                  {m.notable && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300">
                                      95% CI ≠ 0
                                    </span>
                                  )}
                                </div>
                                <div className="text-base font-bold text-white">
                                  {m.adheredAvg !== null ? `${m.adheredAvg}${m.unit}` : '—'}
                                  <span className="ml-1 text-[10px] font-normal text-slate-500">
                                    (n={m.adheredCount})
                                  </span>
                                </div>
                                <div className="text-[11px]">
                                  {m.deltaVsPreStart !== null ? (
                                    <span
                                      className={
                                        m.deltaVsPreStart >= 0
                                          ? 'text-emerald-400 font-medium'
                                          : 'text-rose-400 font-medium'
                                      }
                                    >
                                      {m.deltaVsPreStart >= 0 ? '+' : ''}
                                      {m.deltaVsPreStart}
                                      {m.unit} vs pre-start ({m.preStartAvg}
                                      {m.unit}, n={m.preStartCount})
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">
                                      {m.adheredAvg === null ? 'No adhered data' : 'Need pre-start baseline'}
                                    </span>
                                  )}
                                </div>
                                {m.ci95Low !== null && m.ci95High !== null && (
                                  <div className="text-[10px] text-slate-400">
                                    95% CI: [{m.ci95Low >= 0 ? '+' : ''}
                                    {m.ci95Low}, {m.ci95High >= 0 ? '+' : ''}
                                    {m.ci95High}]{m.unit}
                                    {m.hedgesG !== null && (
                                      <>
                                        {' '}· g={m.hedgesG >= 0 ? '+' : ''}
                                        {m.hedgesG} ({m.effectMagnitude})
                                      </>
                                    )}
                                  </div>
                                )}
                                {m.missedAvg !== null && (
                                  <div className="text-[10px] text-amber-300/80">
                                    Missed days: {m.missedAvg}
                                    {m.unit} (n={m.missedCount})
                                    {m.deltaVsMissed !== null
                                      ? ` · adhered ${m.deltaVsMissed >= 0 ? '+' : ''}${m.deltaVsMissed}${m.unit}`
                                      : ''}
                                  </div>
                                )}
                              </div>
                            ))
                          : impact.metrics.map((m) => (
                              <div
                                key={m.metric}
                                className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3 space-y-1"
                              >
                                <div className="text-[11px] text-slate-400">{m.label}</div>
                                <div className="text-base font-bold text-white">
                                  {m.duringAvg !== null ? `${m.duringAvg}${m.unit}` : '—'}
                                </div>
                                <div className="text-[11px]">
                                  {m.delta !== null ? (
                                    <span
                                      className={
                                        m.delta >= 0 ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'
                                      }
                                    >
                                      {m.delta >= 0 ? '+' : ''}
                                      {m.delta}
                                      {m.unit} vs base ({m.baselineAvg}
                                      {m.unit})
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">
                                      {m.duringAvg === null ? 'No during data' : 'Need baseline days'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
