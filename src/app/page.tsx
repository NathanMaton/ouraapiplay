'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  Activity,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Plug,
  RefreshCw,
} from 'lucide-react';
import { localDate } from '@/lib/dates';
import { getBrowserSupabase } from '@/lib/supabase';
import { getDashboardTab, setDashboardTab, type DashboardTab } from '@/lib/dashboard-tab';
import type { HealthTrackerDay } from '@/lib/health-tracker';
import type {
  ChatMessage,
  DailySummary,
  Experiment,
  ExperimentImpact,
  ExperimentLog,
  HealthSource,
  MediaEvent,
} from '@/lib/types';
import { MarketingHome } from '@/components/MarketingHome';
import { trackFunnel } from '@/lib/funnel-events';
import { OverviewTab } from '@/components/OverviewTab';
import { ChatTab } from '@/components/ChatTab';
import { ExperimentsTab } from '@/components/ExperimentsTab';
import { SourcesTab } from '@/components/SourcesTab';

interface DashboardData {
  sources: HealthSource[];
  dailySummaries: DailySummary[];
  healthTracker: HealthTrackerDay[] | null;
  experiments: Experiment[];
  impacts: ExperimentImpact[];
  logs: ExperimentLog[];
  mediaEvents: MediaEvent[];
  hasSampleData: boolean;
  oauthConfig: {
    whoopOAuthEnabled: boolean;
    ouraOAuthEnabled: boolean;
    appUrl: string;
  };
}

export default function HomePage() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    supabase.auth.getSession().then(({ data: s }) => {
      setSession(s.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) {
        const url = new URL(window.location.href);
        if (url.searchParams.has('auth')) {
          url.searchParams.delete('auth');
          window.history.replaceState(null, '', url);
        }
      }
      setSession(s);
      if (s && event === 'SIGNED_IN') {
        try {
          if (localStorage.getItem('labofone.auth-started')) {
            localStorage.removeItem('labofone.auth-started');
            trackFunnel('signup_completed');
          }
        } catch { /* Analytics must never block sign-in. */ }
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Render the public page in initial HTML, before browser auth resolves.
  return session ? <Dashboard key={session.user.id} session={session} /> : <MarketingHome />;
}

function Dashboard({ session }: { session: Session }) {
  const [tab, setTab] = useState(() => {
    const url = new URL(window.location.href);
    return getDashboardTab(url);
  });
  const [data, setData] = useState<DashboardData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [chatHasMore, setChatHasMore] = useState(false);
  const [chatNextBefore, setChatNextBefore] = useState<string | null>(null);
  const [loadingEarlierChat, setLoadingEarlierChat] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingChat, setLoadingChat] = useState(true);
  const [chatError, setChatError] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const loading = loadingDashboard || loadingChat;

  useEffect(() => {
    const url = new URL(window.location.href);
    const connected = url.searchParams.get('connected');
    const err = url.searchParams.get('error');
    if (connected) {
      setBanner(`Connected ${connected.toUpperCase()} and synced your recent health data.`);
    } else if (err) {
      setBanner(`Connection note: ${err}`);
    }
    if (connected || err) {
      url.searchParams.delete('connected');
      url.searchParams.delete('error');
      window.history.replaceState(null, '', url);
    }
  }, []);

  function goToTab(nextTab: DashboardTab) {
    if (nextTab === tab) return;
    const url = new URL(window.location.href);
    setDashboardTab(url, nextTab);
    window.history.replaceState(null, '', url);
    setTab(nextTab);
    window.scrollTo(0, 0);
  }

  const apiFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      if (!session?.access_token) throw new Error('Not signed in');
      const res = await fetch(path, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          ...(init?.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      return json;
    },
    [session?.access_token]
  );

  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setLoadError(false);
    try {
      setData(await apiFetch('/api/dashboard'));
    } catch {
      setLoadError(true);
    } finally {
      setLoadingDashboard(false);
    }
  }, [apiFetch]);

  const loadChat = useCallback(async () => {
    setLoadingChat(true);
    setChatError(false);
    try {
      const chat = await apiFetch('/api/chat');
      setMessages(chat.messages || []);
      setChatHasMore(Boolean(chat.hasMore));
      setChatNextBefore(chat.nextBefore || null);
    } catch {
      setChatError(true);
    } finally {
      setLoadingChat(false);
    }
  }, [apiFetch]);

  const loadEarlierChat = useCallback(async () => {
    if (!chatNextBefore || loadingEarlierChat) return;
    setLoadingEarlierChat(true);
    try {
      const chat = await apiFetch(`/api/chat?before=${encodeURIComponent(chatNextBefore)}`);
      const older = (chat.messages || []) as ChatMessage[];
      setMessages((prev) => {
        const existing = prev ?? [];
        const seen = new Set(existing.map((m) => m.id));
        const uniqueOlder = older.filter((m) => !seen.has(m.id));
        return [...uniqueOlder, ...existing];
      });
      setChatHasMore(Boolean(chat.hasMore));
      setChatNextBefore(chat.nextBefore || null);
    } finally {
      setLoadingEarlierChat(false);
    }
  }, [apiFetch, chatNextBefore, loadingEarlierChat]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadDashboard(), loadChat()]);
  }, [loadDashboard, loadChat]);

  useEffect(() => {
    if (session?.access_token) {
      loadAll();
    }
  }, [session?.access_token, loadAll]);

  return (
    <div className="min-h-screen bg-[#0a0d12] text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#242e40] bg-[#0a0d12]/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:flex-none">
            <div className="w-8 h-8 shrink-0 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0 lg:max-w-56">
              <div className="text-sm font-bold tracking-tight text-white">Lab of One</div>
              <div className="truncate text-[11px] text-slate-500" title={session.user.email}>{session.user.email}</div>
            </div>
          </div>

          <nav aria-label="Lab of One" className="order-last grid w-full grid-cols-4 gap-1 bg-[#11161f] p-1 rounded-xl border border-[#242e40] lg:order-none lg:flex lg:w-auto">
            <NavBtn
              active={tab === 'overview'}
              onClick={() => goToTab('overview')}
              icon={<LayoutDashboard className="w-3.5 h-3.5" />}
              label="Overview"
            />
            <NavBtn
              active={tab === 'chat'}
              onClick={() => goToTab('chat')}
              icon={<MessageSquare className="w-3.5 h-3.5" />}
              label="Coach Chat"
            />
            <NavBtn
              active={tab === 'experiments'}
              onClick={() => goToTab('experiments')}
              icon={<FlaskConical className="w-3.5 h-3.5" />}
              label="Experiments"
            />
            <NavBtn
              active={tab === 'sources'}
              onClick={() => goToTab('sources')}
              icon={<Plug className="w-3.5 h-3.5" />}
              label="Sources"
            />
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#11161f] hover:bg-[#171e2b] border border-[#242e40] text-slate-300 lg:h-9 lg:w-9"
              title="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => getBrowserSupabase().auth.signOut()}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-xl bg-[#11161f] hover:bg-[#171e2b] border border-[#242e40] text-xs text-slate-300 lg:min-h-9"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {banner && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between">
            <span className="min-w-0 [overflow-wrap:anywhere]">{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-emerald-300 hover:underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-sm text-rose-200">
            <span role="alert">Couldn’t load your Lab of One data. Check your connection and try again.</span>
            <button type="button" onClick={loadDashboard} className="min-h-11 rounded-lg bg-rose-500/20 px-3 font-medium">
              Try again
            </button>
          </div>
        )}

        {!data && !loadError && (
          <div role="status" className="rounded-xl border border-[#242e40] bg-[#11161f] px-4 py-6 text-sm text-slate-300">
            Loading your Lab of One data...
          </div>
        )}

        {data && tab === 'overview' && (
          <OverviewTab
            dailySummaries={data.dailySummaries}
            sources={data.sources}
            logs={data.logs || []}
            healthTracker={data.healthTracker}
            experiments={data.experiments}
            hasSampleData={data.hasSampleData}
            onSaveCheckin={async (payload) => {
              await apiFetch('/api/checkins', { method: 'POST', body: JSON.stringify(payload) });
              await loadAll();
            }}
            onLoadSample={async () => {
              await apiFetch('/api/sample-data', { method: 'POST' });
              await loadAll();
            }}
            onClearSample={async () => {
              await apiFetch('/api/sample-data', { method: 'DELETE' });
              await loadAll();
            }}
            onGoToSources={() => goToTab('sources')}
          />
        )}

        {tab === 'chat' && chatError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-sm text-rose-200">
            <span role="alert">Couldn’t load your chat history.</span>
            <button type="button" onClick={loadChat} className="min-h-11 rounded-lg bg-rose-500/20 px-3 font-medium">
              Retry chat history
            </button>
          </div>
        )}

        {tab === 'chat' && !messages && !chatError && (
          <div role="status" className="rounded-xl border border-[#242e40] bg-[#11161f] px-4 py-6 text-sm text-slate-300">
            Loading your chat history...
          </div>
        )}

        {tab === 'chat' && messages && (
          <ChatTab
            messages={messages}
            hasMore={chatHasMore}
            loadingEarlier={loadingEarlierChat}
            onLoadEarlier={loadEarlierChat}
            context={data ? {
              daysCount: data.dailySummaries.length,
              activeExpCount: data.experiments.filter((e) => e.status === 'active').length,
              connectedProviders: data.sources
                .filter((s) => s.status === 'connected')
                .map((s) => s.display_name),
            } : undefined}
            onSendMessage={async (text) => {
              const optimistic: ChatMessage = {
                id: `temp-${Date.now()}`,
                user_id: session.user.id,
                role: 'user',
                content: text,
                context_snapshot: {},
                created_at: new Date().toISOString(),
              };
              setMessages((prev) => [...(prev ?? []), optimistic]);
              const res = await apiFetch('/api/chat', {
                method: 'POST',
                body: JSON.stringify({ message: text, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
              });
              if (res.message) {
                setMessages((prev) => [...(prev ?? []), res.message]);
              } else {
                await loadChat();
              }
            }}
            onClearChat={async () => {
              await apiFetch('/api/chat', { method: 'DELETE' });
              setMessages([]);
              setChatHasMore(false);
              setChatNextBefore(null);
            }}
          />
        )}

        {data && tab === 'experiments' && (
          <ExperimentsTab
            experiments={data.experiments}
            impacts={data.impacts}
            onCreate={async (payload) => {
              await apiFetch('/api/experiments', {
                method: 'POST',
                body: JSON.stringify(payload),
              });
              await loadAll();
            }}
            onUpdateStatus={async (id, status) => {
              await apiFetch('/api/experiments', {
                method: 'PATCH',
                body: JSON.stringify({ id, status, ended_at: status === 'completed' ? localDate() : undefined }),
              });
              await loadAll();
            }}
            onDelete={async (id) => {
              await apiFetch(`/api/experiments?id=${encodeURIComponent(id)}`, {
                method: 'DELETE',
              });
              await loadAll();
            }}
          />
        )}

        {data && tab === 'sources' && (
          <SourcesTab
            accessToken={session.access_token}
            userEmail={session.user.email}
            sources={data.sources}
            mediaEvents={data.mediaEvents}
            oauthConfig={data.oauthConfig}
            onConnectOuraToken={async (token) => {
              const res = await apiFetch('/api/integrations/oura/connect', {
                method: 'POST',
                body: JSON.stringify({ token }),
              });
              await loadAll();
              return `Connected Oura Ring and synced ${res.syncResult?.syncedCount ?? 0} observations.`;
            }}
            onStartOuraOAuth={async () => {
              const res = await apiFetch('/api/integrations/oura/oauth/start', { method: 'POST' });
              if (res.authorizeUrl) window.location.href = res.authorizeUrl;
            }}
            onSyncOura={async () => {
              const res = await apiFetch('/api/integrations/oura/sync', { method: 'POST' });
              await loadAll();
              return `Synced ${res.syncedCount ?? 0} Oura observations (${res.startDate} to ${res.endDate}).`;
            }}
            onConnectWhoopToken={async (token) => {
              const res = await apiFetch('/api/integrations/whoop/connect', {
                method: 'POST',
                body: JSON.stringify({ token }),
              });
              await loadAll();
              return `Connected Whoop and synced ${res.syncResult?.syncedCount ?? 0} observations.`;
            }}
            onStartWhoopOAuth={async () => {
              const res = await apiFetch('/api/integrations/whoop/oauth/start', { method: 'POST' });
              if (res.authorizeUrl) window.location.href = res.authorizeUrl;
            }}
            onSyncWhoop={async () => {
              const res = await apiFetch('/api/integrations/whoop/sync', { method: 'POST' });
              await loadAll();
              return `Synced ${res.syncedCount ?? 0} Whoop observations (${res.startDate} to ${res.endDate}).`;
            }}
            onImportWhoopCsv={async (csv) => {
              const res = await apiFetch('/api/integrations/whoop/import', {
                method: 'POST',
                body: JSON.stringify({ csv }),
              });
              await loadAll();
              return `Imported ${res.importedDays ?? 0} days (${res.importedCount ?? 0} Whoop metrics) from CSV.`;
            }}
            onImportCpapFile={async (file) => {
              const res = await apiFetch('/api/integrations/cpap/import', {
                method: 'POST',
                body: JSON.stringify(file),
              });
              await loadAll();
              return `Imported ${res.importedNights ?? 0} CPAP nights (${res.firstNight} to ${res.lastNight}) from ${res.formatLabel}.`;
            }}
            onConnectMyAir={async (email, password) => {
              const res = await apiFetch('/api/integrations/cpap/myair/connect', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
              });
              await loadAll();
              return res.importedNights
                ? `Connected myAir and imported ${res.importedNights} nights (${res.firstNight} to ${res.lastNight}). New nights sync every morning.`
                : 'Connected myAir. No nights with therapy found yet; new nights sync every morning.';
            }}
            onSyncMyAir={async () => {
              const res = await apiFetch('/api/integrations/cpap/myair/sync', { method: 'POST' });
              await loadAll();
              return `Synced ${res.importedNights ?? 0} myAir nights${res.lastNight ? ` (latest ${res.lastNight})` : ''}.`;
            }}
            onDisconnect={async (provider) => {
              await apiFetch(`/api/sources?provider=${encodeURIComponent(provider)}`, {
                method: 'DELETE',
              });
              await loadAll();
            }}
            onSendTestCameraEvent={async () => {
              const res = await apiFetch('/api/ingest/passive', {
                method: 'POST',
                body: JSON.stringify({
                  provider: 'camera',
                  display_name: 'Workspace Camera',
                  category: 'passive_camera',
                  event_type: 'posture',
                  summary: 'Workspace camera check: 90m focused desk block, posture 88/100, daylight 460 lux.',
                  labels: ['workspace_cam', 'daylight', 'good_posture'],
                  metrics: { posture_score: 88, desk_presence_min: 90, ambient_lux: 460 },
                  observations: [
                    {
                      domain: 'vision_event',
                      metric_key: 'workspace_posture_score',
                      value_num: 88,
                      unit: '/100',
                    },
                    {
                      domain: 'vision_event',
                      metric_key: 'desk_presence_min',
                      value_num: 90,
                      unit: 'min',
                    },
                  ],
                }),
              });
              await loadAll();
              return `Ingested passive camera event (${res.observationsInserted} observations).`;
            }}
            onExportData={async (format, scope = 'daily') => {
              const res = await fetch(`/api/account/export?format=${format}&scope=${scope}`, {
                headers: { Authorization: `Bearer ${session.access_token}` },
              });
              if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || `Export failed (${res.status})`);
              }
              const blob = await res.blob();
              const disposition = res.headers.get('Content-Disposition') || '';
              const match = disposition.match(/filename="([^"]+)"/);
              const filename = match?.[1] || `lab-of-one-export.${format}`;
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = filename;
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              return `Downloaded ${filename}.`;
            }}
            onDeleteAccount={async (confirmEmail) => {
              await apiFetch('/api/account', {
                method: 'DELETE',
                body: JSON.stringify({ confirmEmail }),
              });
              await getBrowserSupabase().auth.signOut();
            }}
          />
        )}
      </main>
    </div>
  );
}

function NavBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1 text-[11px] font-medium transition sm:text-xs lg:min-h-0 lg:flex-row lg:gap-1.5 lg:px-3 lg:py-1.5 ${
        active ? 'bg-[#171e2b] text-white' : 'text-slate-400 hover:text-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
