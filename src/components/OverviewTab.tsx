'use client';

import { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  ComposedChart,
  ReferenceLine,
} from 'recharts';
import { Sparkles, CheckCircle2, Trash2, Zap, Heart, Moon, Flame, Activity, Wind } from 'lucide-react';
import { localDate } from '@/lib/dates';
import { hasOuraData, hasWearableData, hasWhoopData } from '@/lib/analytics';
import { buildMorningBrief } from '@/lib/morning-brief';
import type { HealthTrackerDay } from '@/lib/health-tracker';
import type { DailySummary, Experiment, ExperimentLog, HealthSource } from '@/lib/types';
import { HealthTrackerActivity } from './HealthTrackerActivity';
import { MorningBriefCard } from './MorningBriefCard';

interface OverviewTabProps {
  dailySummaries: DailySummary[];
  sources: HealthSource[];
  logs: ExperimentLog[];
  healthTracker: HealthTrackerDay[] | null;
  experiments: Experiment[];
  hasSampleData: boolean;
  onSaveCheckin: (payload: {
    log_date: string;
    experiment_id: string | null;
    adhered: boolean | null;
    energy_level: number;
    focus_level: number;
    mood_level: number;
    note: string;
  }) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onClearSample: () => Promise<void>;
  onGoToSources: () => void;
}

export function OverviewTab({
  dailySummaries,
  sources,
  logs,
  healthTracker,
  experiments,
  hasSampleData,
  onSaveCheckin,
  onLoadSample,
  onClearSample,
  onGoToSources,
}: OverviewTabProps) {
  const [range, setRange] = useState<14 | 30>(14);
  const [energy, setEnergy] = useState(7);
  const [focus, setFocus] = useState(7);
  const [mood, setMood] = useState(7);
  const [selectedLogDate, setSelectedLogDate] = useState<string | null>(null);
  const [selectedExp, setSelectedExp] = useState('');
  const [adhered, setAdhered] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);

  const today = localDate();
  const logDate = selectedLogDate ?? today;
  const activeExperimentsForDate = (date: string) =>
    experiments.filter((exp) => exp.status === 'active' && exp.started_at <= date);
  const activeExperiments = activeExperimentsForDate(logDate);
  const experimentId = activeExperiments.some((e) => e.id === selectedExp) ? selectedExp : null;

  const visible = dailySummaries.slice(-range);
  const latest = visible[visible.length - 1] || null;
  const morningBrief = buildMorningBrief({
    dailySummaries,
    sources,
    experiments,
    logs,
    healthTracker,
    today,
  });
  const showOura = hasOuraData(dailySummaries);
  const showWhoop = hasWhoopData(dailySummaries);
  const hrvSleepSubtitle =
    showOura && showWhoop
      ? 'Combined across Whoop and Oura'
      : showWhoop
        ? 'From Whoop'
        : showOura
          ? 'From Oura'
          : 'From your connected wearable';

  const cpapSleepLabel =
    showOura && showWhoop
      ? 'Whoop/Oura sleep'
      : showWhoop
        ? 'Whoop sleep'
        : showOura
          ? 'Oura sleep'
          : 'wearable sleep';
  const cpapSleepSeriesName = `${cpapSleepLabel.charAt(0).toUpperCase()}${cpapSleepLabel.slice(1)} (hrs)`;

  const totalCpapNights = dailySummaries.filter((d) => d.cpap_usage_hrs !== null || d.cpap_ahi !== null).length;
  const cpapDays = visible.filter((d) => d.cpap_usage_hrs !== null || d.cpap_ahi !== null);
  const latestCpap = cpapDays[cpapDays.length - 1] || null;
  const cpapAvg = (get: (d: DailySummary) => number | null) => {
    const vals = cpapDays.map(get).filter((v): v is number => v !== null);
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
  };

  const chartData = visible.map((d) => ({
    ...d,
    shortDate: d.date.slice(5),
    energyScaled: d.energy_level !== null ? d.energy_level * 10 : null,
  }));

  async function handleCheckinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const checkinDate = selectedLogDate ?? localDate();
    const linkedExperimentId = activeExperimentsForDate(checkinDate).some((exp) => exp.id === selectedExp)
      ? selectedExp : null;
    if (linkedExperimentId && adhered === null) return;
    setSaving(true);
    setSavedToast(false);
    setCheckinError(null);
    try {
      await onSaveCheckin({
        log_date: checkinDate,
        experiment_id: linkedExperimentId,
        adhered: linkedExperimentId ? adhered : null,
        energy_level: energy,
        focus_level: focus,
        mood_level: mood,
        note,
      });
      setNote('');
      setAdhered(null);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } catch (err) {
      setCheckinError(err instanceof Error ? err.message : 'Failed to save check-in');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {!hasWearableData(dailySummaries) ? (
        <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">No wearable data synced yet</h2>
            <p className="text-sm text-slate-400">
              Connect your Whoop or Oura in Sources, or load 14 days of realistic sample data to test charts, experiments, and AI chat right now.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoToSources}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
            >
              Connect Whoop / Oura
            </button>
            <button
              type="button"
              disabled={sampleBusy}
              onClick={async () => {
                setSampleBusy(true);
                try {
                  await onLoadSample();
                } finally {
                  setSampleBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-slate-200 font-medium text-xs transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              {sampleBusy ? 'Loading...' : 'Load 14-day sample data'}
            </button>
          </div>
        </div>
      ) : hasSampleData ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <span className="text-amber-200">
            Sample Whoop, Oura &amp; CPAP data is currently loaded so you can explore the dashboard. Clear it anytime once your live wearables are connected.
          </span>
          <button
            type="button"
            disabled={sampleBusy}
            onClick={async () => {
              setSampleBusy(true);
              try {
                await onClearSample();
              } finally {
                setSampleBusy(false);
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium shrink-0"
          >
            <Trash2 className="w-3 h-3" />
            Clear sample
          </button>
        </div>
      ) : null}

      {(hasWearableData(dailySummaries) ||
        morningBrief.activeExperiments.length > 0 ||
        morningBrief.freshness.length > 0 ||
        morningBrief.latestWorkout !== null) && (
        <MorningBriefCard
          brief={morningBrief}
          onJumpToCheckin={() => {
            document
              .getElementById('daily-checkin-card')
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
        />
      )}

      {/* Latest Vitals Strip */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${showOura ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
        <MetricCard
          label="Whoop Recovery"
          value={latest?.whoop_recovery !== null && latest?.whoop_recovery !== undefined ? `${latest.whoop_recovery}%` : '—'}
          icon={<Activity className="w-4 h-4 text-emerald-400" />}
          accent="text-emerald-400"
        />
        {showOura && (
          <MetricCard
            label="Oura Readiness"
            value={latest?.oura_readiness !== null && latest?.oura_readiness !== undefined ? `${latest.oura_readiness}` : '—'}
            icon={<Sparkles className="w-4 h-4 text-sky-400" />}
            accent="text-sky-400"
          />
        )}
        <MetricCard
          label="HRV"
          value={latest?.combined_hrv !== null && latest?.combined_hrv !== undefined ? `${latest.combined_hrv} ms` : '—'}
          icon={<Heart className="w-4 h-4 text-rose-400" />}
          accent="text-rose-300"
        />
        <MetricCard
          label="Sleep"
          value={latest?.combined_sleep_hrs !== null && latest?.combined_sleep_hrs !== undefined ? `${latest.combined_sleep_hrs} h` : '—'}
          icon={<Moon className="w-4 h-4 text-indigo-400" />}
          accent="text-indigo-300"
        />
        <MetricCard
          label="Whoop Strain"
          value={latest?.whoop_strain !== null && latest?.whoop_strain !== undefined ? `${latest.whoop_strain}` : '—'}
          icon={<Flame className="w-4 h-4 text-orange-400" />}
          accent="text-orange-300"
        />
        <MetricCard
          label="Energy"
          value={latest?.energy_level !== null && latest?.energy_level !== undefined ? `${latest.energy_level}/10` : '—'}
          icon={<Zap className="w-4 h-4 text-amber-400" />}
          accent="text-amber-300"
        />
      </div>

      <HealthTrackerActivity days={healthTracker} />

      {/* Charts + Daily Check-in */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {showOura ? 'Recovery, Readiness & Energy' : 'Recovery & Energy'}
                </h3>
                <p className="text-xs text-slate-400">
                  {showOura
                    ? 'Whoop Recovery %, Oura Readiness, and Energy (×10)'
                    : 'Whoop Recovery % and Energy (×10)'}
                </p>
              </div>
              <div className="flex gap-1 bg-[#0a0d12] p-1 rounded-lg border border-[#242e40]">
                {([14, 30] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                      range === r ? 'bg-[#171e2b] text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {r}d
                  </button>
                ))}
              </div>
            </div>
            <div className="h-60">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="shortDate" stroke="#64748b" fontSize={11} />
                    <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="whoop_recovery"
                      name="Whoop Recovery %"
                      stroke="#22c55e"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls
                    />
                    {showOura && (
                      <Line
                        type="monotone"
                        dataKey="oura_readiness"
                        name="Oura Readiness"
                        stroke="#38bdf8"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        connectNulls
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="energyScaled"
                      name="Energy (×10)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Sync a wearable or log a daily check-in to see trends.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-white">HRV (ms) &amp; Sleep Duration (hrs)</h3>
              <p className="text-xs text-slate-400">{hrvSleepSubtitle}</p>
            </div>
            <div className="h-52">
              {chartData.some((d) => d.combined_hrv !== null || d.combined_sleep_hrs !== null) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="shortDate" stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 10]} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar yAxisId="left" dataKey="combined_hrv" name="HRV (ms)" fill="#fb7185" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="combined_sleep_hrs" name="Sleep (hrs)" fill="#818cf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No HRV or sleep data yet.
                </div>
              )}
            </div>
          </div>

          {cpapDays.length > 0 && (
            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">CPAP Therapy vs Wearable Sleep</h3>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-500/15 text-teal-300 border border-teal-500/30">
                      {totalCpapNights} {totalCpapNights === 1 ? 'night' : 'nights'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    ResMed mask-on hours next to {cpapSleepLabel}, with AHI (events/h). Nights are dated by the wake-up morning.
                  </p>
                </div>
                <Wind className="w-4 h-4 text-teal-300 shrink-0" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <CpapStat label="AHI" value={latestCpap?.cpap_ahi} unit="/h" avg={cpapAvg((d) => d.cpap_ahi)} />
                <CpapStat label="Usage" value={latestCpap?.cpap_usage_hrs} unit=" h" avg={cpapAvg((d) => d.cpap_usage_hrs)} />
                <CpapStat label="Mask leak (95%)" value={latestCpap?.cpap_leak_95} unit=" L/min" avg={cpapAvg((d) => d.cpap_leak_95)} />
                <CpapStat label="Pressure (median)" value={latestCpap?.cpap_pressure} unit=" cmH2O" avg={cpapAvg((d) => d.cpap_pressure)} />
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="shortDate" stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="hrs" domain={[0, 10]} stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="ahi" orientation="right" domain={[0, 'auto']} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine yAxisId="ahi" y={5} stroke="#f43f5e" strokeDasharray="2 4" />
                    <Bar yAxisId="hrs" dataKey="cpap_usage_hrs" name="CPAP usage (hrs)" fill="#2dd4bf" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="hrs" dataKey="combined_sleep_hrs" name={cpapSleepSeriesName} fill="#818cf8" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="ahi" type="monotone" dataKey="cpap_ahi" name="AHI (events/h)" stroke="#fb923c" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="shortDate" stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="leak" domain={[0, 'auto']} stroke="#64748b" fontSize={11} />
                    <YAxis yAxisId="press" orientation="right" domain={[0, 20]} stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <ReferenceLine yAxisId="leak" y={24} stroke="#f43f5e" strokeDasharray="2 4" />
                    <Line yAxisId="leak" type="monotone" dataKey="cpap_leak_95" name="Mask leak 95% (L/min)" stroke="#94a3b8" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    <Line yAxisId="press" type="monotone" dataKey="cpap_pressure" name="Median pressure (cmH2O)" stroke="#a78bfa" strokeWidth={2} dot={{ r: 2 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] text-slate-500">
                Dashed red lines: AHI 5/h and ResMed&apos;s 24 L/min leak guide. Machine estimates, not a diagnosis.
              </p>
            </div>
          )}
        </div>

        {/* Daily Energy & Experiment Check-in */}
        <div id="daily-checkin-card" className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 h-fit space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Daily Energy Check-in</h3>
            <p className="text-xs text-slate-400">
              Takes 10 seconds — powers your AI coach &amp; experiment correlations.
            </p>
          </div>

          <form onSubmit={handleCheckinSubmit} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="checkin-date" className="block text-xs font-medium text-slate-300">Check-in date</label>
              <input
                id="checkin-date"
                type="date"
                required
                max={today}
                value={logDate}
                onChange={(e) => {
                  setSelectedLogDate(e.target.value);
                  setAdhered(null);
                }}
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <SliderField label="Energy" value={energy} onChange={setEnergy} color="accent-amber-400" />
            <SliderField label="Focus" value={focus} onChange={setFocus} color="accent-sky-400" />
            <SliderField label="Mood" value={mood} onChange={setMood} color="accent-emerald-400" />

            {activeExperiments.length > 0 && (
              <div className="space-y-2 pt-1 border-t border-[#242e40]">
                <label htmlFor="checkin-experiment" className="block text-xs font-medium text-slate-300">Active experiment</label>
                <select
                  id="checkin-experiment"
                  value={experimentId || ''}
                  onChange={(e) => {
                    setSelectedExp(e.target.value);
                    setAdhered(null);
                  }}
                  className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">No experiment</option>
                  {activeExperiments.map((exp) => (
                    <option key={exp.id} value={exp.id}>
                      {exp.title}
                    </option>
                  ))}
                </select>
                {experimentId && <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={adhered === true}
                    onClick={() => setAdhered(true)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition ${
                      adhered === true
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-[#0a0d12] border-[#242e40] text-slate-400'
                    }`}
                  >
                    Followed protocol
                  </button>
                  <button
                    type="button"
                    aria-pressed={adhered === false}
                    onClick={() => setAdhered(false)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition ${
                      adhered === false
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                        : 'bg-[#0a0d12] border-[#242e40] text-slate-400'
                    }`}
                  >
                    Skipped protocol
                  </button>
                </div>}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Quick note (caffeine, stress, afternoon dip, workout)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Felt sharp all afternoon after 15m walk..."
                className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving || Boolean(experimentId && adhered === null)}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Log Check-in'}
            </button>

            {checkinError && <p role="alert" className="text-xs text-rose-300">{checkinError}</p>}
            {savedToast && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Check-in saved and added to your timeline.
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
  accent,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-4 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-400">{label}</span>
        {icon}
      </div>
      <div className={`text-2xl font-bold tracking-tight ${accent}`}>{value}</div>
    </div>
  );
}

function SliderField({
  label,
  value,
  onChange,
  color,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  color: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="text-white font-semibold">{value} / 10</span>
      </div>
      <input
        type="range"
        min={1}
        max={10}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full ${color}`}
      />
    </div>
  );
}

function CpapStat({
  label,
  value,
  unit,
  avg,
}: {
  label: string;
  value: number | null | undefined;
  unit: string;
  avg: number | null;
}) {
  return (
    <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] px-3 py-2.5">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="text-lg font-semibold text-teal-200">
        {value !== null && value !== undefined ? `${value}${unit}` : '—'}
      </div>
      <div className="text-[10px] text-slate-500">{avg !== null ? `avg ${avg}${unit}` : 'no data'}</div>
    </div>
  );
}
