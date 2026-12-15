-- Milestone 4: Shareable clinician/coach report snapshots and Stripe test-mode subscriptions

create table if not exists public.hl_shared_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  title text not null default 'Clinician Health Report',
  window_days int not null default 30 check (window_days >= 7 and window_days <= 365),
  include_cpap boolean not null default true,
  include_wearables boolean not null default true,
  include_experiments boolean not null default true,
  include_notes boolean not null default false,
  snapshot jsonb not null,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists hl_shared_reports_user_idx
  on public.hl_shared_reports (user_id, created_at desc);

create index if not exists hl_shared_reports_token_idx
  on public.hl_shared_reports (token);

create table if not exists public.hl_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  status text not null default 'inactive',
  test_mode boolean not null default true,
  stripe_customer_id text,
  stripe_subscription_id text,
  stripe_price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists hl_subscriptions_customer_idx
  on public.hl_subscriptions (stripe_customer_id);

alter table public.hl_shared_reports enable row level security;
alter table public.hl_subscriptions enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'hl_shared_reports' and policyname = 'hl_shared_reports_owner_all') then
    create policy hl_shared_reports_owner_all on public.hl_shared_reports
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (select 1 from pg_policies where tablename = 'hl_subscriptions' and policyname = 'hl_subscriptions_owner_select') then
    create policy hl_subscriptions_owner_select on public.hl_subscriptions
      for select using (auth.uid() = user_id);
  end if;
end $$;
