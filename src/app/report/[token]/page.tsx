'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Activity, AlertCircle, Printer, ShieldCheck } from 'lucide-react';
import type { ClinicianReportSnapshot } from '@/lib/clinician-report';

interface LoadedReport {
  title: string;
  createdAt: string;
  expiresAt: string | null;
  snapshot: ClinicianReportSnapshot;
}

function fmt(v: number | null | undefined, unit = ''): string {
  if (v === null || v === undefined) return '—';
  return `${v}${unit}`;
}

export default function SharedClinicianReportPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || '';
  const [report, setReport] = useState<LoadedReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    fetch(`/api/reports/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || `Unable to load report (${res.status})`);
        }
        return json.report as LoadedReport;
      })
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load report');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0d12] text-slate-200 flex items-center justify-center p-6">
        <div className="text-sm text-slate-400">Loading clinician report...</div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="min-h-screen bg-[#0a0d12] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#242e40] bg-[#121720] p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
          <h1 className="text-lg font-semibold text-white">Report unavailable</h1>
          <p className="text-sm text-slate-400">{error || 'This link is invalid, expired, or revoked.'}</p>
          <Link
            href="/"
            className="inline-block text-xs px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-medium hover:bg-emerald-400"
          >
            Go to Health Lab
          </Link>
        </div>
      </div>
    );
  }

  const snap = report.snapshot;

  return (
    <div className="min-h-screen bg-[#0a0d12] text-slate-100 print:bg-white print:text-slate-900">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#242e40] print:border-slate-300 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-emerald-400 print:text-emerald-700 mb-1">
              <Activity className="w-4 h-4" />
              <span className="font-semibold uppercase tracking-wide">Health Lab · Shared Report</span>
            </div>
            <h1 className="text-2xl font-bold text-white print:text-slate-900">{snap.title}</h1>
            <p className="text-xs text-slate-400 print:text-slate-600 mt-1">
              Window: {snap.startDate && snap.endDate ? `${snap.startDate} to ${snap.endDate}` : `Last ${snap.windowDays} days`}
              {' · '}
              Generated {new Date(snap.generatedAt).toLocaleDateString()}
              {report.expiresAt ? ` · Link expires ${new Date(report.expiresAt).toLocaleDateString()}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-medium hover:bg-emerald-400"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        </header>

        <div className="rounded-xl border border-[#242e40] bg-[#121720] print:bg-slate-50 print:border-slate-300 px-4 py-3 text-xs text-slate-300 print:text-slate-700 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 print:text-emerald-700 shrink-0" />
          <span>
            Read-only point-in-time snapshot shared by the patient for clinical or coaching review. Not a medical diagnosis.
          </span>
        </div>

        {snap.cpap && (
          <section className="rounded-2xl border border-[#242e40] bg-[#121720] print:bg-white print:border-slate-300 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white print:text-slate-900">
              CPAP Therapy Summary ({snap.cpap.nightsRecorded} nights)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">≥ 4h Compliance</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.cpap.compliance4hPct, '%')}
                </div>
                <div className="text-[11px] text-slate-500">
                  {snap.cpap.nightsOver4h}/{snap.cpap.nightsRecorded} nights
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Avg Usage</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.cpap.avgUsageHrs, ' hrs')}
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Avg / Max AHI</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.cpap.avgAhi, '/h')}
                </div>
                <div className="text-[11px] text-slate-500">Max {fmt(snap.cpap.maxAhi, '/h')}</div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">95% Leak / Pressure</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.cpap.avgLeak95, ' L/m')}
                </div>
                <div className="text-[11px] text-slate-500">
                  {fmt(snap.cpap.avgPressure, ' cmH2O')} · {snap.cpap.highLeakNights} high-leak nights
                </div>
              </div>
            </div>
          </section>
        )}

        {snap.wearables && (
          <section className="rounded-2xl border border-[#242e40] bg-[#121720] print:bg-white print:border-slate-300 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white print:text-slate-900">
              Wearable Recovery & Sleep ({snap.wearables.daysRecorded} days)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Avg HRV</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.wearables.avgHrv, ' ms')}
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Avg RHR</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.wearables.avgRhr, ' bpm')}
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Avg Sleep</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.wearables.avgSleepHrs, ' hrs')}
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">WHOOP Recovery</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.wearables.avgRecovery, '%')}
                </div>
              </div>
              <div className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-3">
                <div className="text-slate-400 print:text-slate-600">Oura Readiness</div>
                <div className="text-lg font-semibold text-white print:text-slate-900 mt-0.5">
                  {fmt(snap.wearables.avgReadiness, '/100')}
                </div>
              </div>
            </div>
          </section>
        )}

        {snap.experiments.length > 0 && (
          <section className="rounded-2xl border border-[#242e40] bg-[#121720] print:bg-white print:border-slate-300 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white print:text-slate-900">
              N-of-1 Experiments ({snap.experiments.length})
            </h2>
            {snap.experiments.map((exp) => (
              <div
                key={exp.id}
                className="rounded-xl border border-[#242e40] print:border-slate-200 bg-[#0d1118] print:bg-slate-50 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-sm text-white print:text-slate-900">{exp.title}</div>
                  <div className="text-[11px] text-slate-400 print:text-slate-600">
                    {exp.status} · started {exp.startedAt}
                    {exp.endedAt ? ` · ended ${exp.endedAt}` : ''}
                  </div>
                </div>
                {exp.protocol && (
                  <p className="text-xs text-slate-400 print:text-slate-600">Protocol: {exp.protocol}</p>
                )}
                <div className="text-[11px] text-slate-400 print:text-slate-600">
                  Pre-start: {exp.sameDay.preStartDays}d ·{' '}
                  {exp.sameDay.adherenceMode === 'window_fallback' ? 'In-window (unlogged)' : 'Adhered'}:{' '}
                  {exp.sameDay.adheredDays}d · Missed: {exp.sameDay.missedDays}d
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {exp.sameDay.metrics.map((m) => (
                    <div
                      key={m.metric}
                      className="rounded-lg border border-[#1f293a] print:border-slate-200 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200 print:text-slate-800">{m.label}</span>
                        <span className="text-emerald-400 print:text-emerald-700 font-semibold">
                          {m.deltaVsPreStart !== null
                            ? `${m.deltaVsPreStart > 0 ? '+' : ''}${m.deltaVsPreStart}${m.unit}`
                            : '—'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 print:text-slate-600 mt-0.5">
                        Adhered {fmt(m.adheredAvg, m.unit)} (n={m.adheredCount}) vs Pre-start{' '}
                        {fmt(m.preStartAvg, m.unit)} (n={m.preStartCount})
                        {m.ci95Low !== null && m.ci95High !== null
                          ? ` · 95% CI [${m.ci95Low}, ${m.ci95High}]`
                          : ''}
                        {m.hedgesG !== null ? ` · g=${m.hedgesG} (${m.effectMagnitude})` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}

        {snap.dailyRows.length > 0 && (
          <section className="rounded-2xl border border-[#242e40] bg-[#121720] print:bg-white print:border-slate-300 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white print:text-slate-900">
              Daily Log ({snap.dailyRows.length} days)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#242e40] print:border-slate-300 text-slate-400 print:text-slate-600">
                    <th className="py-1.5 pr-3">Date</th>
                    {snap.includedSections.cpap && (
                      <>
                        <th className="py-1.5 pr-3">CPAP Hrs</th>
                        <th className="py-1.5 pr-3">AHI</th>
                        <th className="py-1.5 pr-3">Leak 95%</th>
                      </>
                    )}
                    {snap.includedSections.wearables && (
                      <>
                        <th className="py-1.5 pr-3">HRV</th>
                        <th className="py-1.5 pr-3">Sleep</th>
                        <th className="py-1.5 pr-3">Recovery</th>
                      </>
                    )}
                    {snap.includedSections.notes && <th className="py-1.5">Note</th>}
                  </tr>
                </thead>
                <tbody>
                  {snap.dailyRows
                    .slice()
                    .reverse()
                    .map((row) => (
                      <tr
                        key={row.date}
                        className="border-b border-[#1c2433] print:border-slate-200 text-slate-200 print:text-slate-800"
                      >
                        <td className="py-1.5 pr-3 font-mono text-[11px]">{row.date}</td>
                        {snap.includedSections.cpap && (
                          <>
                            <td className="py-1.5 pr-3">{fmt(row.cpapUsageHrs)}</td>
                            <td className="py-1.5 pr-3">{fmt(row.cpapAhi)}</td>
                            <td className="py-1.5 pr-3">{fmt(row.cpapLeak95)}</td>
                          </>
                        )}
                        {snap.includedSections.wearables && (
                          <>
                            <td className="py-1.5 pr-3">{fmt(row.hrv)}</td>
                            <td className="py-1.5 pr-3">{fmt(row.sleepHrs)}</td>
                            <td className="py-1.5 pr-3">{fmt(row.recovery ?? row.readiness)}</td>
                          </>
                        )}
                        {snap.includedSections.notes && (
                          <td className="py-1.5 text-slate-400 print:text-slate-600">{row.note || ''}</td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
