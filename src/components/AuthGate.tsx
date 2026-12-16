'use client';

import { useState } from 'react';
import {
  Activity,
  Check,
  Download,
  FileText,
  FlaskConical,
  Lock,
  MessageSquare,
  Shield,
  Smartphone,
  Sparkles,
  Wind,
} from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase';

const FREE_FEATURES = [
  'ResMed CPAP import (SD card STR.edf, OSCAR CSV & optional myAir)',
  'WHOOP & Oura unified wake-day dashboard',
  'Daily energy, focus & mood check-ins',
  'Installable web app (PWA) for 5-second mobile check-ins',
  'Full CSV & JSON data export and one-click account deletion',
];

const PRO_FEATURES = [
  'Tool-calling AI Health Coach (logs check-ins, creates experiments, queries full history)',
  'Deep N-of-1 statistics: pre-start baseline vs. missed days, Cohen’s d, 95% CI & 1-day lag',
  'Shareable read-only clinician & coach report links (30-day CPAP + sleep + experiments)',
  'Scheduled daily WHOOP/Oura background sync & Morning Brief',
];

export function AuthGate() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>('year');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    try {
      const supabase = getBrowserSupabase();
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
      });
      if (err) throw err;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in failed');
      setLoading(false);
    }
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const supabase = getBrowserSupabase();
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
          },
        });
        if (err) {
          setError(err.message);
        } else if (!data.session) {
          setNotice('Check your email for a confirmation link, then sign in.');
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  function focusAuth(nextMode: 'signin' | 'signup') {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    document.getElementById('auth-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className="min-h-screen bg-[#0a0d12] text-slate-100">
      {/* Top navigation */}
      <header className="sticky top-0 z-20 border-b border-[#242e40] bg-[#0a0d12]/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
            <span className="text-sm font-bold tracking-tight text-white">Lab of One</span>
          </div>

          <nav aria-label="Landing" className="hidden md:flex items-center gap-6 text-xs text-slate-400">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#pricing" className="hover:text-white transition">Free vs. Pro</a>
            <a href="#privacy" className="hover:text-white transition">Privacy &amp; AI</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => focusAuth('signin')}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white transition"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => focusAuth('signup')}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
            >
              Start free
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-20">
        {/* Hero + Auth */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
              <Smartphone className="w-3.5 h-3.5" />
              Web + Installable PWA · Free CPAP &amp; Wearable Hub
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              CPAP, WHOOP &amp; Oura on one timeline — with N-of-1 experiments that prove what works.
            </h1>

            <p className="text-base text-slate-400 max-w-2xl leading-relaxed">
              Lab of One lines up your ResMed CPAP therapy (AHI, usage, p95 leak, pressure) with
              WHOOP recovery, Oura readiness, HRV, and daily check-ins on the exact same wake
              morning. Run structured self-experiments and talk to a data-grounded AI Coach.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3.5 space-y-1">
                <Wind className="w-4 h-4 text-teal-400" />
                <div className="text-xs font-semibold text-white">ResMed SD &amp; OSCAR</div>
                <p className="text-[11px] text-slate-400">
                  Drop in STR.edf or OSCAR Summary CSV for full nightly pressure &amp; leak.
                </p>
              </div>
              <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3.5 space-y-1">
                <FlaskConical className="w-4 h-4 text-amber-400" />
                <div className="text-xs font-semibold text-white">Credible N-of-1</div>
                <p className="text-[11px] text-slate-400">
                  Separate pre-start baseline from missed days with effect sizes &amp; 95% CIs.
                </p>
              </div>
              <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3.5 space-y-1">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <div className="text-xs font-semibold text-white">AI Coach + Reports</div>
                <p className="text-[11px] text-slate-400">
                  Ask questions across your data or share a 30-day clinician link.
                </p>
              </div>
            </div>
          </div>

          {/* Sign in / Sign up card */}
          <div id="auth-card" className="lg:col-span-5">
            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-4 shadow-xl shadow-black/30">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    {mode === 'signin' ? 'Sign in to Lab of One' : 'Create your free account'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {mode === 'signin'
                      ? 'Pick up your dashboard, experiments, and coach chat.'
                      : 'Free forever for CPAP upload and WHOOP/Oura dashboard.'}
                  </p>
                </div>
              </div>

              {error && (
                <div role="alert" className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}
              {notice && (
                <div role="status" className="rounded-lg bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200">
                  {notice}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
              >
                Continue with Google
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#242e40]" />
                <span className="mx-3 text-xs text-slate-500">or email</span>
                <div className="flex-grow border-t border-[#242e40]" />
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (6+ characters)"
                  className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-slate-100 font-medium text-sm transition disabled:opacity-50"
                >
                  {mode === 'signin' ? 'Sign in with Email' : 'Create Free Account'}
                </button>
              </form>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'signin' ? 'signup' : 'signin');
                    setError(null);
                    setNotice(null);
                  }}
                  className="text-xs text-slate-400 hover:text-emerald-400 transition"
                >
                  {mode === 'signin'
                    ? 'Need an account? Sign up free'
                    : 'Already have an account? Sign in'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold text-white">Built for people who actually test their sleep &amp; recovery</h2>
            <p className="text-sm text-slate-400 max-w-2xl">
              Other apps trap CPAP in one silo and wearables in another. Lab of One aligns every
              source to the same morning so you can see what actually moves HRV, energy, and AHI.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-300">
                <Wind className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">CPAP + Wearables Side by Side</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Upload ResMed SD card <code className="text-teal-300">STR.edf</code> or OSCAR
                Summary CSV directly in your browser (or connect myAir), then compare AHI, p95 mask
                leak, and pressure right next to WHOOP recovery and Oura readiness.
              </p>
            </div>

            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
                <FlaskConical className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Real N-of-1 Experiment Math</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Test mouth tape, mask swaps, magnesium, or caffeine cutoffs with structured
                protocols. Compare adhered days against clean pre-start baselines with Cohen&apos;s d,
                95% confidence intervals, and 1-day lag analysis.
              </p>
            </div>

            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-300">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Clinician Reports &amp; AI Coach</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Generate a read-only, print-ready 30-day report link for your sleep specialist or
                coach, and chat with an AI Coach that queries your full history without inventing
                numbers or diagnosing.
              </p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold text-white">Simple Free &amp; Pro tiers</h2>
            <p className="text-sm text-slate-400">
              Start free with full CPAP and wearable dashboards. Upgrade when you want deep N-of-1
              statistics, tool-calling AI coaching, and shareable clinician links.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-white">Free</h3>
                  <span className="text-2xl font-bold text-white">$0</span>
                </div>
                <p className="text-xs text-slate-400">
                  Everything you need to unify CPAP therapy and wearable recovery.
                </p>
                <ul className="space-y-2.5 text-xs text-slate-300">
                  {FREE_FEATURES.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => focusAuth('signup')}
                className="w-full py-2.5 rounded-xl bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-white font-semibold text-xs transition"
              >
                Create free account
              </button>
            </div>

            <div className="rounded-2xl bg-[#11161f] border border-emerald-500/40 p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-white">Pro</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      14-day free trial
                    </span>
                  </div>
                  <div className="inline-flex rounded-lg bg-[#0a0d12] border border-[#242e40] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setBillingInterval('month')}
                      className={`px-2 py-1 rounded-md font-medium transition ${
                        billingInterval === 'month'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingInterval('year')}
                      className={`px-2 py-1 rounded-md font-medium transition ${
                        billingInterval === 'year'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Annual · Save 27%
                    </button>
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">
                    {billingInterval === 'year' ? '$79/yr' : '$9/mo'}
                  </span>
                  <span className="text-xs text-slate-400">
                    {billingInterval === 'year'
                      ? '($6.58/mo billed annually · 14-day free trial)'
                      : 'or $79/yr · 14-day free trial'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  For self-experimenters and CPAP users who want statistical rigor and an active AI Coach.
                </p>
                <ul className="space-y-2.5 text-xs text-slate-300">
                  {PRO_FEATURES.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => focusAuth('signup')}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
              >
                Start 14-day free trial
              </button>
            </div>
          </div>
        </section>

        {/* Privacy & AI Disclosure */}
        <section id="privacy" className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-4">
          <div className="flex items-center gap-2 text-white">
            <Shield className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-semibold">Privacy, Data Ownership &amp; AI Disclosure</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-400 leading-relaxed">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Lock className="w-3.5 h-3.5 text-emerald-400" /> Encrypted &amp; Isolated
              </div>
              <p>
                Wearable OAuth tokens and optional myAir credentials are encrypted at rest with
                AES-256-GCM. Postgres Row-Level Security isolates every user&apos;s data.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" /> AI Data Processing
              </div>
              <p>
                When you message the AI Coach, summarized daily metrics and experiment stats are
                sent to our configured LLM provider via Vercel AI Gateway to generate your reply.
                Lab of One is not a medical device and never diagnoses or prescribes CPAP pressure.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Download className="w-3.5 h-3.5 text-amber-400" /> Export or Delete Anytime
              </div>
              <p>
                Download your complete history as CSV or JSON whenever you want, or permanently
                delete your account and every health record in one step from Sources &amp; Account.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#242e40] py-6 text-center text-xs text-slate-500 space-y-2">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <a href="/cpap-whoop-oura-dashboard" className="hover:text-slate-300">
            CPAP + WHOOP/Oura Dashboard
          </a>
          <a href="/sleephq-alternative" className="hover:text-slate-300">
            SleepHQ Alternative
          </a>
          <a href="/guava-alternative" className="hover:text-slate-300">
            Guava Health Alternative
          </a>
          <a href="/gyroscope-alternative" className="hover:text-slate-300">
            Gyroscope Alternative
          </a>
        </div>
        <div>Lab of One · Personal CPAP, Wearable &amp; N-of-1 Experiment Hub</div>
      </footer>
    </div>
  );
}
