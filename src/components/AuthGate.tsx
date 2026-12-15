'use client';

import { useState } from 'react';
import { Activity, FlaskConical, MessageSquare, Camera } from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabase';

export function AuthGate() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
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
        if (err) throw err;
        if (!data.session) {
          setNotice('Check your email for a confirmation link, then sign in.');
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#0a0d12]">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 mb-2">
            <Activity className="w-6 h-6" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Health Lab</h1>
          <p className="text-sm text-slate-400">
            Unite Whoop &amp; Oura biometrics, run N=1 energy experiments, and talk to your data.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3">
            <Activity className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
            <div className="text-xs text-slate-300 font-medium">Whoop + Oura</div>
          </div>
          <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3">
            <FlaskConical className="w-4 h-4 text-amber-400 mx-auto mb-1" />
            <div className="text-xs text-slate-300 font-medium">Experiments</div>
          </div>
          <div className="rounded-xl bg-[#11161f] border border-[#242e40] p-3">
            <div className="flex justify-center gap-1 mb-1">
              <MessageSquare className="w-4 h-4 text-sky-400" />
              <Camera className="w-4 h-4 text-violet-400" />
            </div>
            <div className="text-xs text-slate-300 font-medium">AI + Passive</div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200">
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
              placeholder="Password"
              className="w-full rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-slate-100 font-medium text-sm transition disabled:opacity-50"
            >
              {mode === 'signin' ? 'Sign in with Email' : 'Create Account'}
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
                ? 'Need an account? Sign up with email'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Uses your existing Health Tracker Supabase account. All wearable tokens are encrypted at rest.
        </p>
      </div>
    </div>
  );
}
