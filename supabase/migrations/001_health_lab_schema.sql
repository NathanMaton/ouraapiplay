-- Health Lab unified personal health data schema
-- Designed for Whoop, Oura, manual check-ins, and future passive sources (workspace camera feeds, additional wearables, environment sensors).

create table if not exists public.hl_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, -- 'whoop' | 'oura' | 'camera' | 'garmin' | 'manual' | etc.
  category text not null default 'wearable', -- 'wearable' | 'passive_camera' | 'environment' | 'manual'
  display_name text not null,
  status text not null default 'disconnected', -- 'connected' | 'disconnected' | 'error' | 'planned'
  auth_type text not null default 'oauth2', -- 'oauth2' | 'pat' | 'webhook' | 'import' | 'none'
  external_user_id text,
  config jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- Server-only encrypted credentials (RLS enabled with no client policies -> service_role only)
create table if not exists public.hl_source_credentials (
  source_id uuid primary key references public.hl_sources(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  credentials_enc text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Unified time-series observations across wearables, manual check-ins, and passive/camera feeds
create table if not exists public.hl_observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid references public.hl_sources(id) on delete set null,
  provider text not null, -- 'whoop' | 'oura' | 'manual' | 'camera' | etc.
  domain text not null, -- 'recovery' | 'sleep' | 'strain' | 'energy' | 'biometric' | 'activity' | 'vision_event' | 'environment'
  metric_key text not null, -- e.g. 'recovery_score', 'readiness_score', 'hrv_ms', 'resting_hr_bpm', 'sleep_duration_min', 'sleep_score', 'strain_score', 'energy_rating', 'focus_rating', 'workspace_posture_score'
  recorded_date date not null,
  observed_at timestamptz not null,
  value_num double precision,
  value_text text,
  unit text,
  confidence double precision default 1.0,
  metadata jsonb not null default '{}'::jsonb,
  external_id text,
  created_at timestamptz not null default now(),
  unique (user_id, provider, metric_key, observed_at)
);

create index if not exists hl_observations_user_date_idx
  on public.hl_observations (user_id, recorded_date desc, provider);

create index if not exists hl_observations_user_metric_idx
  on public.hl_observations (user_id, metric_key, recorded_date desc);

-- Passive media / workspace camera feed events (ready for Phase 2 camera integration)
create table if not exists public.hl_media_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid references public.hl_sources(id) on delete set null,
  captured_at timestamptz not null default now(),
  recorded_date date not null default current_date,
  event_type text not null, -- 'posture' | 'desk_presence' | 'lighting' | 'activity_detected' | 'break' | 'meal_or_drink'
  summary text not null,
  labels jsonb not null default '[]'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  storage_ref text,
  created_at timestamptz not null default now()
);

create index if not exists hl_media_events_user_date_idx
  on public.hl_media_events (user_id, captured_at desc);

-- Personal N=1 experiments
create table if not exists public.hl_experiments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  hypothesis text not null default '',
  protocol text not null default '',
  target_metrics text[] not null default array['energy_rating', 'recovery_score', 'hrv_ms']::text[],
  status text not null default 'active', -- 'active' | 'paused' | 'completed'
  started_at date not null default current_date,
  ended_at date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hl_experiments_user_status_idx
  on public.hl_experiments (user_id, status, started_at desc);

-- Daily subjective check-ins & experiment adherence logs
create table if not exists public.hl_experiment_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  experiment_id uuid references public.hl_experiments(id) on delete set null,
  log_date date not null default current_date,
  adhered boolean,
  energy_level int check (energy_level is null or (energy_level >= 1 and energy_level <= 10)),
  focus_level int check (focus_level is null or (focus_level >= 1 and focus_level <= 10)),
  mood_level int check (mood_level is null or (mood_level >= 1 and mood_level <= 10)),
  tags text[] not null default '{}'::text[],
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hl_experiment_logs_user_date_idx
  on public.hl_experiment_logs (user_id, log_date desc);

-- Persistent AI Health Coach chat messages
create table if not exists public.hl_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  context_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists hl_chat_messages_user_created_idx
  on public.hl_chat_messages (user_id, created_at asc);

-- Enable Row Level Security on every table
alter table public.hl_sources enable row level security;
alter table public.hl_source_credentials enable row level security;
alter table public.hl_observations enable row level security;
alter table public.hl_media_events enable row level security;
alter table public.hl_experiments enable row level security;
alter table public.hl_experiment_logs enable row level security;
alter table public.hl_chat_messages enable row level security;

-- RLS policies (hl_source_credentials intentionally has NO client policies)
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'hl_sources' and policyname = 'hl_sources_owner_all') then
    create policy hl_sources_owner_all on public.hl_sources
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_observations' and policyname = 'hl_observations_owner_all') then
    create policy hl_observations_owner_all on public.hl_observations
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_media_events' and policyname = 'hl_media_events_owner_all') then
    create policy hl_media_events_owner_all on public.hl_media_events
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_experiments' and policyname = 'hl_experiments_owner_all') then
    create policy hl_experiments_owner_all on public.hl_experiments
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_experiment_logs' and policyname = 'hl_experiment_logs_owner_all') then
    create policy hl_experiment_logs_owner_all on public.hl_experiment_logs
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_chat_messages' and policyname = 'hl_chat_messages_owner_all') then
    create policy hl_chat_messages_owner_all on public.hl_chat_messages
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
