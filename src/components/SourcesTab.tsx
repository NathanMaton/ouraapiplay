'use client';

import React, { useState } from 'react';
import {
  Activity,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  Unplug,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { HealthSource, MediaEvent } from '@/lib/types';
import ReportsAndBillingSection from './ReportsAndBillingSection';

export interface CpapUpload {
  fileName: string;
  text?: string;
  base64?: string;
}

const CPAP_FORMAT_NAMES: Record<string, string> = {
  resmed_sd: 'ResMed SD card',
  oscar: 'OSCAR CSV',
  myair: 'myAir',
};

function readCpapFile(file: File): Promise<CpapUpload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    if (/\.edf$/i.test(file.name)) {
      reader.onload = () => {
        const bytes = new Uint8Array(reader.result as ArrayBuffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        resolve({ fileName: file.name, base64: btoa(binary) });
      };
      reader.readAsArrayBuffer(file);
    } else {
      reader.onload = () => resolve({ fileName: file.name, text: String(reader.result || '') });
      reader.readAsText(file);
    }
  });
}

interface SourcesTabProps {
  accessToken?: string;
  userEmail?: string | null;
  sources: HealthSource[];
  mediaEvents: MediaEvent[];
  oauthConfig: {
    whoopOAuthEnabled: boolean;
    ouraOAuthEnabled: boolean;
    appUrl: string;
  };
  onConnectOuraToken: (token: string) => Promise<string>;
  onStartOuraOAuth: () => Promise<void>;
  onSyncOura: () => Promise<string>;
  onConnectWhoopToken: (token: string) => Promise<string>;
  onStartWhoopOAuth: () => Promise<void>;
  onSyncWhoop: () => Promise<string>;
  onImportWhoopCsv: (csv: string) => Promise<string>;
  onImportCpapFile: (file: CpapUpload) => Promise<string>;
  onConnectMyAir: (email: string, password: string) => Promise<string>;
  onSyncMyAir: () => Promise<string>;
  onDisconnect: (provider: string) => Promise<void>;
  onSendTestCameraEvent: () => Promise<string>;
  onExportData: (format: 'json' | 'csv', scope?: 'daily' | 'observations') => Promise<string>;
  onDeleteAccount: (confirmEmail: string) => Promise<void>;
}

export function SourcesTab({
  accessToken,
  userEmail,
  sources,
  mediaEvents,
  oauthConfig,
  onConnectOuraToken,
  onStartOuraOAuth,
  onSyncOura,
  onConnectWhoopToken,
  onStartWhoopOAuth,
  onSyncWhoop,
  onImportWhoopCsv,
  onImportCpapFile,
  onConnectMyAir,
  onSyncMyAir,
  onDisconnect,
  onSendTestCameraEvent,
  onExportData,
  onDeleteAccount,
}: SourcesTabProps) {
  const whoop = sources.find((s) => s.provider === 'whoop');
  const oura = sources.find((s) => s.provider === 'oura');
  const cpap = sources.find((s) => s.provider === 'cpap');
  const cpapFormatRaw = cpap?.config?.last_import_format;
  const cpapFormat = typeof cpapFormatRaw === 'string' ? CPAP_FORMAT_NAMES[cpapFormatRaw] ?? cpapFormatRaw : null;

  const [ouraToken, setOuraToken] = useState('');
  const [whoopToken, setWhoopToken] = useState('');
  const [myairEmail, setMyairEmail] = useState('');
  const [myairPassword, setMyairPassword] = useState('');
  const myairSync = cpap?.status === 'connected' && cpap?.config?.myair_sync === true;
  const myairAccount = typeof cpap?.config?.myair_email === 'string' ? cpap.config.myair_email : null;
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteEmailInput, setDeleteEmailInput] = useState('');

  const whoopRedirect = `${oauthConfig.appUrl}/api/integrations/whoop/oauth/callback`;
  const ouraRedirect = `${oauthConfig.appUrl}/api/integrations/oura/oauth/callback`;

  function copyText(label: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  }

  async function run(key: string, fn: () => Promise<string | void>) {
    setBusy(key);
    setFeedback(null);
    try {
      const msg = await fn();
      if (msg) setFeedback({ kind: 'ok', text: msg });
    } catch (e) {
      setFeedback({ kind: 'err', text: e instanceof Error ? e.message : 'Action failed' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* WHOOP CARD */}
        <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Whoop (API v2)</h3>
                <p className="text-xs text-slate-400">Recovery %, HRV, Resting HR, Strain &amp; Sleep</p>
              </div>
            </div>
            <StatusPill status={whoop?.status || 'disconnected'} />
          </div>

          {whoop?.status === 'connected' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-xs">
              <span className="text-slate-400">
                Last synced:{' '}
                <span className="text-slate-200">
                  {whoop.last_synced_at ? new Date(whoop.last_synced_at).toLocaleString() : 'Never'}
                </span>
              </span>
              <div className="flex gap-2">
                {whoop.auth_type !== 'import' && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => run('whoop-sync', onSyncWhoop)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-medium"
                  >
                    <RefreshCw className={`w-3 h-3 ${busy === 'whoop-sync' ? 'animate-spin' : ''}`} />
                    Sync 30d
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    run('whoop-disc', async () => {
                      await onDisconnect('whoop');
                      return 'Whoop disconnected.';
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium"
                >
                  <Unplug className="w-3 h-3" /> Disconnect
                </button>
              </div>
            </div>
          )}

          {/* Option 1: OAuth 2.0 */}
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">1. Connect via Whoop OAuth 2.0</span>
              <a
                href="https://developer.whoop.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
              >
                Whoop Developer Portal <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {oauthConfig.whoopOAuthEnabled ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('whoop-oauth', onStartWhoopOAuth)}
                className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
              >
                Sign in with Whoop
              </button>
            ) : (
              <div className="space-y-2 text-[11px] text-slate-400">
                <p>
                  Create an OAuth app at <span className="text-slate-200">developer.whoop.com</span>, set the Redirect URI below, and add{' '}
                  <code className="text-emerald-300">WHOOP_CLIENT_ID</code> &amp;{' '}
                  <code className="text-emerald-300">WHOOP_CLIENT_SECRET</code> in Vercel env vars:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg bg-[#11161f] border border-[#242e40] px-2.5 py-1.5 text-[11px] text-slate-200">
                    {whoopRedirect}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('whoop', whoopRedirect)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171e2b] text-slate-200"
                  >
                    <Copy className="w-3 h-3" />
                    {copied === 'whoop' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Option 2: Direct Token or CSV Export */}
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-3">
            <div className="text-xs font-semibold text-white">
              2. Quick Connect (Access Token or CSV Export)
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={whoopToken}
                onChange={(e) => setWhoopToken(e.target.value)}
                placeholder="Paste Whoop OAuth access token..."
                className="flex-1 rounded-xl bg-[#11161f] border border-[#242e40] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={busy !== null || !whoopToken.trim()}
                onClick={() =>
                  run('whoop-tok', async () => {
                    const msg = await onConnectWhoopToken(whoopToken.trim());
                    setWhoopToken('');
                    return msg;
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-xs font-medium text-white disabled:opacity-50"
              >
                {busy === 'whoop-tok' ? 'Syncing...' : 'Connect'}
              </button>
            </div>
            <label className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl border border-dashed border-[#2c3850] hover:border-emerald-500/50 text-xs text-slate-300 cursor-pointer transition">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Upload Whoop physiological_cycles.csv export</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const text = String(reader.result || '');
                    run('whoop-csv', () => onImportWhoopCsv(text));
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* OURA CARD */}
        <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Oura Ring (API v2)</h3>
                <p className="text-xs text-slate-400">Readiness, Sleep Score, HRV, RHR &amp; Activity</p>
              </div>
            </div>
            <StatusPill status={oura?.status || 'disconnected'} />
          </div>

          {oura?.status === 'connected' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-xs">
              <span className="text-slate-400">
                Last synced:{' '}
                <span className="text-slate-200">
                  {oura.last_synced_at ? new Date(oura.last_synced_at).toLocaleString() : 'Never'}
                </span>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => run('oura-sync', onSyncOura)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-medium"
                >
                  <RefreshCw className={`w-3 h-3 ${busy === 'oura-sync' ? 'animate-spin' : ''}`} />
                  Sync 30d
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    run('oura-disc', async () => {
                      await onDisconnect('oura');
                      return 'Oura disconnected.';
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium"
                >
                  <Unplug className="w-3 h-3" /> Disconnect
                </button>
              </div>
            </div>
          )}

          {/* Option 1: Personal Access Token */}
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">1. Personal Access Token (Fastest)</span>
              <a
                href="https://cloud.ouraring.com/personal-access-tokens"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
              >
                Create Oura Token <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[11px] text-slate-400">
              Generate a token at Oura Cloud and paste it below. Lab of One encrypts it with AES-256-GCM and syncs your last 30 days immediately.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={ouraToken}
                onChange={(e) => setOuraToken(e.target.value)}
                placeholder="Paste Oura Personal Access Token..."
                className="flex-1 rounded-xl bg-[#11161f] border border-[#242e40] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                disabled={busy !== null || !ouraToken.trim()}
                onClick={() =>
                  run('oura-tok', async () => {
                    const msg = await onConnectOuraToken(ouraToken.trim());
                    setOuraToken('');
                    return msg;
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
              >
                {busy === 'oura-tok' ? 'Syncing...' : 'Connect & Sync'}
              </button>
            </div>
          </div>

          {/* Option 2: Oura OAuth */}
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2">
            <div className="text-xs font-semibold text-white">2. Oura OAuth 2.0 (Optional)</div>
            {oauthConfig.ouraOAuthEnabled ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('oura-oauth', onStartOuraOAuth)}
                className="w-full py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold text-xs transition"
              >
                Sign in with Oura OAuth
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-[#11161f] border border-[#242e40] px-2.5 py-1.5 text-[11px] text-slate-300">
                  {ouraRedirect}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('oura', ouraRedirect)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#171e2b] text-slate-200 text-[11px]"
                >
                  <Copy className="w-3 h-3" />
                  {copied === 'oura' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CPAP CARD */}
      <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-300">
              <Wind className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">ResMed CPAP (AirSense / AirCurve)</h3>
              <p className="text-xs text-slate-400">
                Nightly AHI, usage hours, mask leak &amp; pressure, lined up with{' '}
                {oura?.status === 'connected' && whoop?.status === 'connected'
                  ? 'Whoop/Oura sleep'
                  : whoop?.status === 'connected'
                    ? 'Whoop sleep'
                    : oura?.status === 'connected'
                      ? 'Oura sleep'
                      : 'wearable sleep'}
              </p>
            </div>
          </div>
          <StatusPill status={cpap?.status || 'disconnected'} />
        </div>

        {cpap?.status === 'connected' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0a0d12] border border-[#242e40] px-3.5 py-2.5 text-xs">
            <span className="text-slate-400">
              Last import:{' '}
              <span className="text-slate-200">
                {cpap.last_synced_at ? new Date(cpap.last_synced_at).toLocaleString() : 'Never'}
              </span>
              {cpapFormat && <span className="text-slate-500"> · {cpapFormat}</span>}
            </span>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                run('cpap-disc', async () => {
                  await onDisconnect('cpap');
                  return 'CPAP source disconnected. Imported nights stay in your history.';
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium"
            >
              <Unplug className="w-3 h-3" /> Disconnect
            </button>
          </div>
        )}

        {/* Primary CPAP Path: OSCAR / ResMed SD card STR.edf */}
        <div className="rounded-xl bg-[#0a0d12] border border-teal-500/40 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              1. ResMed SD card (<code className="text-teal-300">STR.edf</code>) or OSCAR Summary CSV
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-teal-500/15 text-teal-300 border border-teal-500/30">
              Recommended · Free
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Full nightly detail including AHI, usage hours, 95th-percentile mask leak, and median/p95 pressure — no third-party login required. Upload <code className="text-teal-300">STR.edf</code> from the root of your ResMed SD card, or export <strong className="text-slate-200">File &gt; Export CSV &gt; Summary</strong> from{' '}
            <a href="https://www.sleepfiles.com/OSCAR/" target="_blank" rel="noreferrer" className="text-teal-300 hover:underline">OSCAR</a>. Re-importing the same nights updates them instead of duplicating.
          </p>
          <CpapUploadButton
            label="Upload STR.edf or OSCAR Summary CSV"
            accept=".edf,.csv,text/csv"
            disabled={busy !== null}
            busy={busy === 'cpap-sd'}
            onFile={(file) => run('cpap-sd', async () => onImportCpapFile(await readCpapFile(file)))}
          />
        </div>

        {/* Secondary CPAP Paths: myAir auto-sync + myAir file upload */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2.5">
            <span className="text-xs font-semibold text-white">2. Automatic myAir sync (Optional, North America)</span>
            {myairSync ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">
                  Signed in as <span className="text-slate-200">{myairAccount}</span>. New nights sync every morning.
                  {cpap?.last_error && <span className="block text-rose-300">Last sync failed: {cpap.last_error}</span>}
                </span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => run('myair-sync', onSyncMyAir)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 text-xs font-medium disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${busy === 'myair-sync' ? 'animate-spin' : ''}`} /> Sync now
                </button>
              </div>
            ) : (
              <>
                <p className="text-[11px] text-slate-400">
                  Sign in with your myAir login once to pull new nights automatically every morning. Uses myAir&apos;s private web API (North America accounts without email MFA); myAir reports AHI, usage, and leak, not pressure.
                </p>
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!myairEmail.trim() || !myairPassword) return;
                    run('myair-connect', async () => {
                      const msg = await onConnectMyAir(myairEmail.trim(), myairPassword);
                      setMyairPassword('');
                      return msg;
                    });
                  }}
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      autoComplete="username"
                      value={myairEmail}
                      onChange={(e) => setMyairEmail(e.target.value)}
                      placeholder="myAir email"
                      className="flex-1 rounded-lg bg-[#11161f] border border-[#242e40] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={myairPassword}
                      onChange={(e) => setMyairPassword(e.target.value)}
                      placeholder="myAir password"
                      className="flex-1 rounded-lg bg-[#11161f] border border-[#242e40] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy !== null || !myairEmail.trim() || !myairPassword}
                    className="self-start px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-teal-200 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy === 'myair-connect' ? 'Connecting...' : 'Connect myAir'}
                  </button>
                </form>
              </>
            )}
          </div>
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2.5">
            <span className="text-xs font-semibold text-white">3. myAir JSON / CSV upload (Backup)</span>
            <p className="text-[11px] text-slate-400">
              Import nightly records from <span className="text-slate-300">myair.resmed.com</span> (GetPatientSleepRecords JSON) or a CSV with Date, Usage hours, Events per hour (AHI), and Leak (L/min) columns.
            </p>
            <CpapUploadButton
              label="Upload myAir JSON or CSV"
              accept=".json,.csv,application/json,text/csv"
              disabled={busy !== null}
              busy={busy === 'cpap-myair'}
              onFile={(file) => run('cpap-myair', async () => onImportCpapFile(await readCpapFile(file)))}
            />
          </div>
        </div>
      </div>

      {/* PASSIVE CAMERA & FUTURE SOURCES CARD */}
      {process.env.NODE_ENV !== 'production' && (
        <div className="rounded-2xl bg-[#11161f] border border-violet-500/30 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Workspace Camera Feeds &amp; Passive Sensors (Phase 2 Ready)
                </h3>
                <p className="text-xs text-slate-400">
                  The unified <code className="text-violet-300">hl_observations</code> +{' '}
                  <code className="text-violet-300">hl_media_events</code> data model already accepts passive camera &amp; environment streams via{' '}
                  <code className="text-violet-300">POST /api/ingest/passive</code>.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run('cam-test', onSendTestCameraEvent)}
              className="px-3.5 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 text-xs font-semibold transition"
            >
              {busy === 'cam-test' ? 'Sending...' : 'Send Test Camera Event'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <pre className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 text-[11px] text-slate-300 overflow-x-auto">
{`POST ${oauthConfig.appUrl}/api/ingest/passive
Authorization: Bearer <supabase_access_token>

{
  "provider": "camera",
  "category": "passive_camera",
  "event_type": "posture",
  "summary": "2h desk block, natural daylight 450 lux",
  "observations": [
    { "domain": "vision_event", "metric_key": "workspace_posture_score", "value_num": 86, "unit": "/100" },
    { "domain": "vision_event", "metric_key": "desk_presence_min", "value_num": 120, "unit": "min" }
  ]
}`}
            </pre>

            <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-200">Recent Passive Events</div>
              {mediaEvents.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No passive camera events ingested yet. Click &ldquo;Send Test Camera Event&rdquo; to verify the pipeline end to end.
                </p>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {mediaEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-lg bg-[#11161f] border border-[#242e40] p-2.5 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-violet-300">{ev.event_type}</span>
                        <span className="text-slate-500">{ev.captured_at.slice(0, 16).replace('T', ' ')}</span>
                      </div>
                      <div className="text-slate-300">{ev.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ACCOUNT, DATA EXPORT & PRIVACY CARD */}
      <div className="rounded-2xl bg-[#11161f] border border-[#242e40] p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Account, Data Export &amp; Privacy</h3>
            <p className="text-xs text-slate-400">
              Export all of your Lab of One records anytime or permanently delete your account.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#0a0d12] border border-[#242e40] p-4 space-y-3">
            <div className="text-xs font-semibold text-white">Export your data</div>
            <p className="text-[11px] text-slate-400">
              Download your unified daily summaries (CSV), raw observations (CSV), or complete
              account archive (JSON including experiments, check-ins, and coach chat — never
              credentials).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('export-csv-daily', () => onExportData('csv', 'daily'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-xs text-slate-200 font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                {busy === 'export-csv-daily' ? 'Exporting...' : 'Daily CSV'}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('export-csv-obs', () => onExportData('csv', 'observations'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171e2b] hover:bg-[#1f293b] border border-[#2c3850] text-xs text-slate-200 font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                {busy === 'export-csv-obs' ? 'Exporting...' : 'Observations CSV'}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('export-json', () => onExportData('json'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs text-emerald-200 font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {busy === 'export-json' ? 'Exporting...' : 'Full JSON'}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-[#0a0d12] border border-rose-500/25 p-4 space-y-3">
            <div className="text-xs font-semibold text-white">Delete account &amp; data</div>
            <p className="text-[11px] text-slate-400">
              Permanently deletes your Lab of One account, encrypted tokens, CPAP &amp; wearable
              observations, experiments, check-ins, and chat history. This cannot be undone.
            </p>
            {!showDeleteConfirm ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs text-rose-300 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete my account
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3">
                <p className="text-[11px] text-rose-200">
                  Type <code className="text-white">{userEmail || 'your email'}</code> to confirm permanent deletion:
                </p>
                <input
                  type="email"
                  value={deleteEmailInput}
                  onChange={(e) => setDeleteEmailInput(e.target.value)}
                  placeholder={userEmail || 'your@email.com'}
                  className="w-full rounded-lg bg-[#0a0d12] border border-rose-500/40 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      setDeleteEmailInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#171e2b] text-xs text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      busy !== null ||
                      !userEmail ||
                      deleteEmailInput.trim().toLowerCase() !== userEmail.trim().toLowerCase()
                    }
                    onClick={() =>
                      run('delete-account', async () => {
                        await onDeleteAccount(deleteEmailInput.trim());
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs text-white font-semibold disabled:opacity-40"
                  >
                    {busy === 'delete-account' ? 'Deleting...' : 'Permanently delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          AI Coach disclosure: when you send a message in Coach Chat, summarized daily metrics and
          experiment results are sent to the configured LLM provider via Vercel AI Gateway. Lab of One
          is for personal tracking only and does not diagnose or prescribe medical changes.
        </p>
      </div>

      {accessToken && <ReportsAndBillingSection accessToken={accessToken} />}
    </div>
  );
}

function CpapUploadButton({
  label,
  accept,
  disabled,
  busy,
  onFile,
}: {
  label: string;
  accept: string;
  disabled: boolean;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label
      className={`flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl border border-dashed border-[#2c3850] hover:border-teal-500/50 text-xs text-slate-300 transition ${
        disabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
      }`}
    >
      <Upload className="w-3.5 h-3.5 text-teal-300" />
      <span>{busy ? 'Importing...' : label}</span>
      <input
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function StatusPill({ status }: { status: string }) {
  const connected = status === 'connected';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
        connected
          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
          : 'bg-slate-800 text-slate-400 border border-slate-700'
      }`}
    >
      {connected && <CheckCircle2 className="w-3 h-3" />}
      {connected ? 'Connected' : 'Not connected'}
    </span>
  );
}
