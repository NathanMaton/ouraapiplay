'use client';

import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Dumbbell,
  FlaskConical,
  Sun,
  Wind,
} from 'lucide-react';
import type { MorningBrief } from '@/lib/morning-brief';

interface MorningBriefCardProps {
  brief: MorningBrief;
  onJumpToCheckin: () => void;
}

function formatAge(ageHours: number | null): string {
  if (ageHours === null) return 'Not synced';
  if (ageHours < 1) return 'Just now';
  if (ageHours < 24) return `${Math.round(ageHours)}h ago`;
  return `${Math.round(ageHours / 24)}d ago`;
}

export function MorningBriefCard({ brief, onJumpToCheckin }: MorningBriefCardProps) {
  const pendingExps = brief.activeExperiments.filter((e) => !e.checkedInToday);

  return (
    <section
      aria-label="Morning Brief"
      className="rounded-2xl bg-gradient-to-br from-[#11161f] to-[#0e1520] border border-emerald-500/25 p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sun className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Morning Brief</h2>
            {brief.date && (
              <span className="text-[11px] text-slate-500">· Latest day {brief.date}</span>
            )}
          </div>
          <p className="text-xs text-slate-300">{brief.headline}</p>
        </div>

        {brief.freshness.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {brief.freshness.map((src) => (
              <span
                key={src.provider}
                title={src.lastError ? `Sync error: ${src.lastError}` : undefined}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                  src.lastError
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                    : src.stale
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {src.lastError ? (
                  <AlertCircle className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                {src.displayName}: {formatAge(src.ageHours)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Recovery / Sleep */}
        <div className="rounded-xl bg-[#0a0d12]/80 border border-[#242e40] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Recovery &amp; HRV
          </div>
          <div className="text-sm font-semibold text-white">
            {brief.recovery.whoopRecovery !== null && `WHOOP ${brief.recovery.whoopRecovery}%`}
            {brief.recovery.whoopRecovery !== null && brief.recovery.ouraReadiness !== null && ' · '}
            {brief.recovery.ouraReadiness !== null && `Oura ${brief.recovery.ouraReadiness}`}
            {brief.recovery.whoopRecovery === null && brief.recovery.ouraReadiness === null && '—'}
          </div>
          <div className="text-[11px] text-slate-400">
            {brief.recovery.hrv !== null ? `HRV ${brief.recovery.hrv} ms` : 'No HRV'}
            {brief.recovery.hrvDeltaVs7d !== null && (
              <span
                className={
                  brief.recovery.hrvDeltaVs7d >= 0 ? ' text-emerald-400' : ' text-rose-400'
                }
              >
                {' '}
                ({brief.recovery.hrvDeltaVs7d >= 0 ? '+' : ''}
                {brief.recovery.hrvDeltaVs7d} vs 7d)
              </span>
            )}
            {brief.recovery.sleepHrs !== null && ` · ${brief.recovery.sleepHrs}h sleep`}
          </div>
        </div>

        {/* CPAP */}
        <div className="rounded-xl bg-[#0a0d12]/80 border border-[#242e40] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Wind className="w-3.5 h-3.5 text-teal-400" />
            CPAP Therapy{brief.cpap?.date ? ` (${brief.cpap.date.slice(5)})` : ''}
          </div>
          {brief.cpap ? (
            <>
              <div className="text-sm font-semibold text-white">
                {brief.cpap.ahi !== null ? `AHI ${brief.cpap.ahi}/h` : 'AHI —'}
                {brief.cpap.usageHrs !== null ? ` · ${brief.cpap.usageHrs}h` : ''}
              </div>
              <div className="text-[11px] text-slate-400">
                {brief.cpap.leak95 !== null ? (
                  <span className={brief.cpap.goodSeal ? 'text-teal-300' : 'text-amber-300'}>
                    Leak p95 {brief.cpap.leak95} L/min
                  </span>
                ) : (
                  'No leak data'
                )}
                {brief.cpap.pressure !== null && ` · ${brief.cpap.pressure} cmH2O`}
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">No CPAP nights imported yet</div>
          )}
        </div>

        {/* Training */}
        <div className="rounded-xl bg-[#0a0d12]/80 border border-[#242e40] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Dumbbell className="w-3.5 h-3.5 text-orange-400" />
            Recent Training
          </div>
          {brief.latestWorkout ? (
            <>
              <div className="text-sm font-semibold text-white truncate" title={brief.latestWorkout.summary}>
                {brief.latestWorkout.summary}
              </div>
              <div className="text-[11px] text-slate-400">Logged {brief.latestWorkout.date}</div>
            </>
          ) : (
            <div className="text-xs text-slate-500">No recent strength sessions</div>
          )}
        </div>

        {/* Active Experiments */}
        <div className="rounded-xl bg-[#0a0d12]/80 border border-[#242e40] p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
            Today&apos;s Experiments
          </div>
          {brief.activeExperiments.length === 0 ? (
            <div className="text-xs text-slate-500">No active experiments</div>
          ) : pendingExps.length === 0 ? (
            <div className="inline-flex items-center gap-1 text-xs text-emerald-300 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              All {brief.activeExperiments.length} checked in today
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-white truncate">
                {pendingExps[0].title}
                {pendingExps.length > 1 ? ` +${pendingExps.length - 1}` : ''}
              </div>
              <button
                type="button"
                onClick={onJumpToCheckin}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-semibold transition"
              >
                Log check-in
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
