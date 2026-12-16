'use client';

import { useCallback, useEffect, useState } from 'react';
import { clearSignupIntent, readSignupIntent, saveSignupIntent } from '@/lib/signup-intent';
import { trackFunnel } from '@/lib/funnel-events';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Link2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface SharedReportRow {
  id: string;
  token: string;
  title: string;
  window_days: number;
  include_cpap: boolean;
  include_wearables: boolean;
  include_experiments: boolean;
  include_notes: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface BillingStatus {
  plan: 'free' | 'pro';
  status: string;
  testMode: boolean;
  configured: boolean;
  intervals?: { monthly: boolean; annual: boolean };
  pricing?: { monthlyUsd: number; annualUsd: number; trialDays: number };
  trialEligible?: boolean;
  hasCustomer: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export default function ReportsAndBillingSection({
  accessToken,
}: {
  accessToken: string;
}) {
  const [reports, setReports] = useState<SharedReportRow[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loadingReports, setLoadingReports] = useState(true);
  const [creatingReport, setCreatingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [title, setTitle] = useState('30-Day Clinician Summary');
  const [windowDays, setWindowDays] = useState(30);
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [includeCpap, setIncludeCpap] = useState(true);
  const [includeWearables, setIncludeWearables] = useState(true);
  const [includeExperiments, setIncludeExperiments] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(false);

  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>(() => {
    const intent = readSignupIntent();
    return intent?.plan === 'pro' ? intent.interval : 'year';
  });
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);

  const authFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(path, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          ...(init?.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      return json;
    },
    [accessToken]
  );

  const loadAll = useCallback(async () => {
    setLoadingReports(true);
    try {
      const [repRes, billRes] = await Promise.all([
        authFetch('/api/reports').catch(() => ({ reports: [], migrationRequired: true })),
        authFetch('/api/billing/status').catch(() => null),
      ]);
      setReports(repRes.reports || []);
      setMigrationRequired(Boolean(repRes.migrationRequired));
      if (billRes) setBilling(billRes);
    } finally {
      setLoadingReports(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (accessToken) loadAll();
  }, [accessToken, loadAll]);

  useEffect(() => {
    if (readSignupIntent()?.plan === 'pro') document.getElementById('plan-billing')?.scrollIntoView({ block: 'center' });
  }, []);

  useEffect(() => {
    if (billing?.plan === 'pro') clearSignupIntent();
  }, [billing?.plan]);

  function selectInterval(interval: 'month' | 'year') {
    setBillingInterval(interval);
    saveSignupIntent({ plan: 'pro', interval });
    const url = new URL(window.location.href);
    url.searchParams.set('plan', 'pro');
    url.searchParams.set('interval', interval);
    window.history.replaceState(null, '', url);
  }

  async function handleCreateReport(e: React.FormEvent) {
    e.preventDefault();
    setCreatingReport(true);
    setReportError(null);
    try {
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          title,
          windowDays,
          expiresInDays,
          includeCpap,
          includeWearables,
          includeExperiments,
          includeNotes,
        }),
      });
      if (res.report) {
        setReports((prev) => [res.report, ...prev]);
      }
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Could not create report link');
    } finally {
      setCreatingReport(false);
    }
  }

  async function handleRevoke(id: string) {
    setReportError(null);
    try {
      await authFetch(`/api/reports?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setReports((prev) =>
        prev.map((r) => (r.id === id ? { ...r, revoked_at: new Date().toISOString() } : r))
      );
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Could not revoke report');
    }
  }

  function shareUrl(token: string): string {
    if (typeof window === 'undefined') return `/report/${token}`;
    return `${window.location.origin}/report/${token}`;
  }

  async function copyLink(report: SharedReportRow) {
    const url = shareUrl(report.token);
    await navigator.clipboard?.writeText(url);
    setCopiedId(report.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleUpgrade() {
    setBillingBusy(true);
    setBillingMsg(null);
    try {
      const res = await authFetch('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ interval: billingInterval }),
      });
      if (res.url) {
        trackFunnel('checkout_started', billingInterval);
        window.location.href = res.url;
      }
    } catch (err) {
      setBillingMsg(err instanceof Error ? err.message : 'Could not start Stripe checkout');
    } finally {
      setBillingBusy(false);
    }
  }

  async function handleOpenPortal() {
    setBillingBusy(true);
    setBillingMsg(null);
    try {
      const res = await authFetch('/api/billing/portal', { method: 'POST' });
      if (res.url) {
        window.location.href = res.url;
      }
    } catch (err) {
      setBillingMsg(err instanceof Error ? err.message : 'Could not open Stripe billing portal');
    } finally {
      setBillingBusy(false);
    }
  }

  const activeReports = reports.filter((r) => !r.revoked_at);

  return (
    <div className="space-y-6">
      {/* Shareable Clinician / Coach Report Links */}
      <div className="rounded-2xl border border-[#242e40] bg-[#121720] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              Shareable Clinician & Coach Reports
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Generate a read-only, print/PDF-ready snapshot link for your sleep doctor or coach.
              Revoke anytime; personal notes stay excluded unless you opt in.
            </p>
          </div>
          <span className="shrink-0 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Pro Feature
          </span>
        </div>

        <form onSubmit={handleCreateReport} className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="md:col-span-2">
            <label className="block text-slate-400 mb-1">Report title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              className="w-full rounded-xl border border-[#242e40] bg-[#0a0d12] px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500/60"
              placeholder="e.g. Sleep Clinic 30-Day CPAP + HRV Report"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Data window</label>
            <select
              value={windowDays}
              onChange={(e) => setWindowDays(Number(e.target.value))}
              className="w-full rounded-xl border border-[#242e40] bg-[#0a0d12] px-3 py-2 text-slate-100"
            >
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Link expires after</label>
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              className="w-full rounded-xl border border-[#242e40] bg-[#0a0d12] px-3 py-2 text-slate-100"
            >
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </div>

          <div className="md:col-span-2 flex flex-wrap gap-4 pt-1 text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCpap}
                onChange={(e) => setIncludeCpap(e.target.checked)}
                className="accent-emerald-500"
              />
              CPAP compliance & AHI
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeWearables}
                onChange={(e) => setIncludeWearables(e.target.checked)}
                className="accent-emerald-500"
              />
              WHOOP / Oura recovery & HRV
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeExperiments}
                onChange={(e) => setIncludeExperiments(e.target.checked)}
                className="accent-emerald-500"
              />
              N-of-1 experiments & stats
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => setIncludeNotes(e.target.checked)}
                className="accent-emerald-500"
              />
              Include personal daily notes
            </label>
          </div>

          <div className="md:col-span-2 flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={creatingReport || migrationRequired}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-50"
            >
              <Link2 className="w-3.5 h-3.5" />
              {creatingReport ? 'Creating link...' : 'Create shareable link'}
            </button>
            {migrationRequired && (
              <span className="text-amber-300 text-[11px]">
                Apply Supabase migration 002_reports_and_billing.sql to enable report links.
              </span>
            )}
          </div>
        </form>

        {reportError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {reportError}
          </div>
        )}

        {!loadingReports && activeReports.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#1e2636]">
            <div className="text-xs font-medium text-slate-300">Active shared links</div>
            {activeReports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#242e40] bg-[#0a0d12] px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-100 truncate">{rep.title}</div>
                  <div className="text-[11px] text-slate-400">
                    {rep.window_days}d window · created {new Date(rep.created_at).toLocaleDateString()}
                    {rep.expires_at ? ` · expires ${new Date(rep.expires_at).toLocaleDateString()}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyLink(rep)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#242e40] bg-[#121720] text-slate-200 hover:bg-[#192232]"
                  >
                    {copiedId === rep.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy link
                      </>
                    )}
                  </button>
                  <a
                    href={`/report/${rep.token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#242e40] bg-[#121720] text-slate-200 hover:bg-[#192232]"
                  >
                    <ExternalLink className="w-3 h-3" />
                    View
                  </a>
                  <button
                    type="button"
                    onClick={() => handleRevoke(rep.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                  >
                    <Trash2 className="w-3 h-3" />
                    Revoke
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Plan & Billing */}
      <div id="plan-billing" className="rounded-2xl border border-[#242e40] bg-[#121720] p-6 space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-sky-400" />
              Plan & Billing
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Free tier ($0) includes CPAP upload (OSCAR/STR.edf & myAir) and the WHOOP/Oura dashboard.
              Pro ($9/mo or $79/yr with a 14-day free trial) unlocks tool-calling AI Coach, deep N-of-1
              statistics, and shareable clinician links.
            </p>
          </div>
          {billing?.testMode ? (
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <ShieldCheck className="w-3 h-3" />
              Stripe Test Mode
            </span>
          ) : billing?.configured ? (
            <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3 h-3" />
              Stripe Checkout Ready
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242e40] bg-[#0a0d12] p-4 text-xs">
          <div>
            <div className="text-slate-400">Current plan</div>
            <div className="text-sm font-semibold text-white flex items-center gap-2 mt-0.5">
              {billing?.plan === 'pro' ? (
                <>
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  {billing.testMode ? 'Lab of One Pro (Test Mode)' : 'Lab of One Pro'}
                </>
              ) : (
                'Free'
              )}
            </div>
            {billing?.currentPeriodEnd && (
              <div className="text-[11px] text-slate-400 mt-0.5">
                {billing.cancelAtPeriodEnd ? 'Ends' : 'Renews'}{' '}
                {new Date(billing.currentPeriodEnd).toLocaleDateString()}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {billing?.hasCustomer &&
            ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(billing.status) ? (
              <button
                type="button"
                onClick={handleOpenPortal}
                disabled={billingBusy}
                className="px-3.5 py-2 rounded-xl border border-[#2c3850] bg-[#121720] text-slate-100 hover:bg-[#192232] font-medium disabled:opacity-50"
              >
                {billingBusy
                  ? 'Opening...'
                  : billing.testMode
                    ? 'Manage test billing'
                    : 'Manage billing'}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#121720] border border-[#242e40] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => selectInterval('month')}
                    aria-pressed={billingInterval === 'month'}
                    className={`px-2 py-1 rounded-md font-medium ${
                      billingInterval === 'month'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    $9/mo
                  </button>
                  <button
                    type="button"
                    onClick={() => selectInterval('year')}
                    aria-pressed={billingInterval === 'year'}
                    className={`px-2 py-1 rounded-md font-medium ${
                      billingInterval === 'year'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    $79/yr
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleUpgrade}
                  disabled={
                    billingBusy ||
                    (billing !== null &&
                      !(billingInterval === 'year'
                        ? billing.intervals?.annual
                        : billing.intervals?.monthly ?? billing.configured))
                  }
                  className="px-3.5 py-2 rounded-xl bg-sky-500 text-slate-950 hover:bg-sky-400 font-semibold disabled:opacity-50"
                >
                  {billingBusy
                    ? 'Redirecting...'
                    : billing?.trialEligible === false
                      ? `Upgrade to Pro (${billingInterval === 'year' ? '$79/yr' : '$9/mo'}${billing?.testMode ? ' · Test Mode' : ''})`
                      : `Start 14-day Pro trial (${billingInterval === 'year' ? '$79/yr' : '$9/mo'}${billing?.testMode ? ' · Test Mode' : ''})`}
                </button>
              </div>
            )}
          </div>
        </div>

        {billing && !billing.configured && (
          <p className="text-[11px] text-slate-400">
            Pro pricing ($9/mo or $79/yr with a 14-day free trial) activates automatically once{' '}
            <code className="text-slate-300">STRIPE_SECRET_KEY</code>,{' '}
            <code className="text-slate-300">STRIPE_PRO_MONTHLY_PRICE_ID</code>,{' '}
            <code className="text-slate-300">STRIPE_PRO_ANNUAL_PRICE_ID</code>, and{' '}
            <code className="text-slate-300">STRIPE_WEBHOOK_SECRET</code> are set in Vercel.
          </p>
        )}

        {billingMsg && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {billingMsg}
          </div>
        )}
      </div>
    </div>
  );
}
