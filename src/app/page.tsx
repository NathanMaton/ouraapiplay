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
import type {
  ChatMessage,
  DailySummary,
  Experiment,
  ExperimentImpact,
  HealthSource,
  MediaEvent,
} from '@/lib/types';
import { AuthGate } from '@/components/AuthGate';
import { OverviewTab } from '@/components/OverviewTab';
import { ChatTab } from '@/components/ChatTab';
import { ExperimentsTab } from '@/components/ExperimentsTab';
import { SourcesTab } from '@/components/SourcesTab';

type Tab = 'overview' | 'chat' | 'experiments' | 'sources';

interface DashboardData {
  sources: HealthSource[];
  dailySummaries: DailySummary[];
  experiments: Experiment[];
  impacts: ExperimentImpact[];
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
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<DashboardData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab') as Tab | null;
    if (t && ['overview', 'chat', 'experiments', 'sources'].includes(t)) {
      setTab(t);
    }
    const connected = params.get('connected');
    const err = params.get('error');
    if (connected) {
      setBanner(`Connected ${connected.toUpperCase()} and synced your recent health data.`);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (err) {
      setBanner(`Connection note: ${err}`);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    supabase.auth.getSession().then(({ data: s }) => {
      setSession(s.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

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

  const loadAll = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    try {
      const [dash, chat] = await Promise.all([
        apiFetch('/api/dashboard'),
        apiFetch('/api/chat'),
      ]);
      setData(dash);
      setMessages(chat.messages || []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, session?.access_token]);

  useEffect(() => {
    if (session?.access_token) {
      loadAll();
    }
  }, [session?.access_token, loadAll]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0d12] text-slate-400 text-sm">
        Loading Health Lab...
      </div>
    );
  }

  if (!session) {
    return <AuthGate />;
  }

  const sources = data?.sources || [];
  const dailySummaries = data?.dailySummaries || [];
  const experiments = data?.experiments || [];
  const impacts = data?.impacts || [];
  const mediaEvents = data?.mediaEvents || [];
  const oauthConfig = data?.oauthConfig || {
    whoopOAuthEnabled: false,
    ouraOAuthEnabled: false,
    appUrl: typeof window !== 'undefined' ? window.location.origin : '',
  };

  return (
    <div className="min-h-screen bg-[#0a0d12] text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#242e40] bg-[#0a0d12]/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">Health Lab</div>
              <div className="text-[11px] text-slate-500">{session.user.email}</div>
            </div>
          </div>

          <nav className="flex items-center gap-1 bg-[#11161f] p-1 rounded-xl border border-[#242e40]">
            <NavBtn
              active={tab === 'overview'}
              onClick={() => setTab('overview')}
              icon={<LayoutDashboard className="w-3.5 h-3.5" />}
              label="Overview"
            />
            <NavBtn
              active={tab === 'chat'}
              onClick={() => setTab('chat')}
              icon={<MessageSquare className="w-3.5 h-3.5" />}
              label="Coach Chat"
            />
            <NavBtn
              active={tab === 'experiments'}
              onClick={() => setTab('experiments')}
              icon={<FlaskConical className="w-3.5 h-3.5" />}
              label="Experiments"
            />
            <NavBtn
              active={tab === 'sources'}
              onClick={() => setTab('sources')}
              icon={<Plug className="w-3.5 h-3.5" />}
              label="Sources"
            />
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="p-2 rounded-xl bg-[#11161f] hover:bg-[#171e2b] border border-[#242e40] text-slate-300"
              title="Refresh data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => getBrowserSupabase().auth.signOut()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#11161f] hover:bg-[#171e2b] border border-[#242e40] text-xs text-slate-300"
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
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-emerald-300 hover:underline ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {tab === 'overview' && (
          <OverviewTab
            dailySummaries={dailySummaries}
            experiments={experiments}
            hasSampleData={Boolean(data?.hasSampleData)}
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
            onGoToSources={() => setTab('sources')}
          />
        )}

        {tab === 'chat' && (
          <ChatTab
            messages={messages}
            daysCount={dailySummaries.length}
            activeExpCount={experiments.filter((e) => e.status === 'active').length}
            connectedProviders={sources
              .filter((s) => s.status === 'connected')
              .map((s) => s.display_name)}
            onSendMessage={async (text) => {
              const optimistic: ChatMessage = {
                id: `temp-${Date.now()}`,
                user_id: session.user.id,
                role: 'user',
                content: text,
                context_snapshot: {},
                created_at: new Date().toISOString(),
              };
              setMessages((prev) => [...prev, optimistic]);
              const res = await apiFetch('/api/chat', {
                method: 'POST',
                body: JSON.stringify({ message: text, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
              });
              if (res.message) {
                setMessages((prev) => [...prev, res.message]);
              } else {
                await loadAll();
              }
            }}
            onClearChat={async () => {
              await apiFetch('/api/chat', { method: 'DELETE' });
              setMessages([]);
            }}
          />
        )}

        {tab === 'experiments' && (
          <ExperimentsTab
            experiments={experiments}
            impacts={impacts}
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

        {tab === 'sources' && (
          <SourcesTab
            sources={sources}
            mediaEvents={mediaEvents}
            oauthConfig={oauthConfig}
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
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
        active ? 'bg-[#171e2b] text-white' : 'text-slate-400 hover:text-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
