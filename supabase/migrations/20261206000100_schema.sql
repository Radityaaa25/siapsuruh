-- Siapsuruh v3.0 — core schema
-- Money is stored in whole rupiah (BIGINT). Never use floats for money.

create extension if not exists pgcrypto;
create extension if not exists postgis;
create extension if not exists pg_cron;

create or replace function public.forbid_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'tabel append-only: operasi % ditolak', tg_op
    using errcode = 'P0001';
end;
$$;

-- Public identity (safe to expose to other authenticated users).
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  avatar_url text,
  bio text check (char_length(bio) <= 280),
  avg_rating numeric(3,2),
  rating_count int not null default 0,
  completed_jobs int not null default 0,
  level text not null default 'bronze' check (level in ('bronze','silver','gold')),
  created_at timestamptz not null default now()
);

-- Private account state. Only RPCs may change these values.
create table if not exists public.user_accounts (
  user_id uuid primary key references public.user_profiles(id) on delete cascade,
  wallet_balance_idr bigint not null default 0 check (wallet_balance_idr >= 0),
  escrow_balance_idr bigint not null default 0 check (escrow_balance_idr >= 0),
  reward_points int not null default 0 check (reward_points >= 0),
  cancelled_jobs int not null default 0,
  strike_count int not null default 0,
  suspended_until timestamptz,
  accepted_tos_at timestamptz,
  is_system boolean not null default false
);

create table if not exists public.job_categories (
  slug text primary key,
  label text not null,
  mode_hint text check (mode_hint in ('offline','online','both')),
  price_floor_idr bigint not null default 15000
);

create table if not exists public.micro_jobs (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.user_profiles(id),
  solver_id uuid references public.user_profiles(id),
  title text not null check (char_length(title) <= 120),
  raw_description text not null check (char_length(raw_description) <= 500),
  job_mode text not null check (job_mode in ('offline','online')),
  category text not null references public.job_categories(slug),
  area_label text,
  geom_public geography(point,4326),
  geohash5 text,
  price_idr bigint not null check (price_idr > 0),
  agreed_price_idr bigint check (agreed_price_idr > 0),
  reward_points_offer int not null default 10 check (reward_points_offer between 0 and 50),
  ai_checklist jsonb not null default '[]'::jsonb,
  checklist_state jsonb not null default '[]'::jsonb,
  ai_meta jsonb,
  status text not null default 'pending_review' check (status in (
    'pending_review','needs_review','rejected','open','negotiating','funded',
    'in_progress','submitted','completed','cancelled','expired','disputed')),
  auto_accept boolean not null default true,
  expires_at timestamptz not null,
  funded_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  revision_count int not null default 0 check (revision_count <= 1),
  created_at timestamptz not null default now(),
  constraint offline_needs_geom check (job_mode = 'online' or geom_public is not null)
);

create index if not exists idx_jobs_open_geo on public.micro_jobs using gist (geom_public) where status = 'open';
create index if not exists idx_jobs_open_feed on public.micro_jobs (job_mode, created_at desc, id desc) where status = 'open';
create index if not exists idx_jobs_requester on public.micro_jobs (requester_id, status);
create index if not exists idx_jobs_solver on public.micro_jobs (solver_id, status) where solver_id is not null;
create index if not exists idx_jobs_expiry on public.micro_jobs (expires_at) where status = 'open';
create index if not exists idx_jobs_autorelease on public.micro_jobs (submitted_at) where status = 'submitted';

-- Exact location lives separately so RLS can protect it row by row.
create table if not exists public.job_locations_private (
  job_id uuid primary key references public.micro_jobs(id) on delete cascade,
  geom geography(point,4326) not null,
  address_text text
);

create table if not exists public.job_offers (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  solver_id uuid not null references public.user_profiles(id),
  offered_price_idr bigint not null check (offered_price_idr > 0),
  message text check (char_length(message) <= 280),
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','countered','withdrawn')),
  round int not null default 1 check (round between 1 and 3),
  created_at timestamptz not null default now()
);
create unique index if not exists idx_offers_unique_round
  on public.job_offers (job_id, solver_id, round);
create index if not exists idx_offers_job on public.job_offers (job_id, status);

create table if not exists public.job_proofs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  uploader_id uuid not null references public.user_profiles(id),
  kind text not null check (kind in ('photo','file','gps_checkin')),
  storage_path text,
  checkin_geom geography(point,4326),
  accuracy_m numeric(8,2),
  exif_meta jsonb,
  checklist_state jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_proofs_job on public.job_proofs (job_id, created_at desc);

create table if not exists public.job_messages (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  sender_id uuid not null references public.user_profiles(id),
  body text check (char_length(body) <= 1000),
  image_path text,
  created_at timestamptz not null default now()
);
create index if not exists idx_messages_job on public.job_messages (job_id, created_at);

create table if not exists public.job_reviews (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  reviewer_id uuid not null references public.user_profiles(id),
  reviewee_id uuid not null references public.user_profiles(id),
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 280),
  revealed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, reviewer_id)
);
create index if not exists idx_reviews_reviewee on public.job_reviews (reviewee_id, revealed_at);

-- Append-only ledger. amount_idr > 0 means wallet in, < 0 wallet out.
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id),
  job_id uuid references public.micro_jobs(id),
  tx_type text not null check (tx_type in ('topup','escrow_lock','escrow_refund',
    'job_payout','platform_fee','cancel_compensation','point_redeem',
    'withdrawal','dispute_adjustment')),
  amount_idr bigint not null,
  escrow_delta_idr bigint not null default 0,
  points_delta int not null default 0,
  balance_after_idr bigint not null,
  escrow_after_idr bigint not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists idx_ledger_user on public.wallet_transactions (user_id, created_at desc);
create index if not exists idx_ledger_job on public.wallet_transactions (job_id);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.user_profiles(id),
  target_type text not null check (target_type in ('job','user','message')),
  target_id uuid not null,
  reason text not null,
  detail text,
  status text not null default 'open'
    check (status in ('open','reviewing','actioned','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_reports_status on public.reports (status, created_at desc);

create table if not exists public.disputes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.micro_jobs(id),
  opened_by uuid not null references public.user_profiles(id),
  reason text not null,
  resolution text check (resolution in ('release','refund','split')),
  solver_share_pct int check (solver_share_pct between 0 and 100),
  resolved_by uuid references public.user_profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.ai_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.user_profiles(id),
  job_id uuid references public.micro_jobs(id),
  stage text not null check (stage in ('analyze','publish_recheck')),
  input_hash text not null,
  model text not null,
  prompt_version text not null,
  policy_version text not null,
  decision text not null check (decision in ('ok','rejected','needs_review')),
  injection_suspected boolean not null default false,
  latency_ms int,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_audit_job on public.ai_audit_log (job_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications (user_id, created_at desc);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_roles (
  user_id uuid primary key references public.user_profiles(id) on delete cascade,
  role text not null check (role in ('moderator','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.user_profiles(id),
  action text not null,
  target_type text,
  target_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_created on public.admin_audit_log (created_at desc);

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.touch_app_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_app_settings_touch on public.app_settings;
create trigger trg_app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_app_settings();

drop trigger if exists trg_ledger_immutable on public.wallet_transactions;
create trigger trg_ledger_immutable
  before update or delete on public.wallet_transactions
  for each row execute function public.forbid_mutation();

drop trigger if exists trg_admin_audit_immutable on public.admin_audit_log;
create trigger trg_admin_audit_immutable
  before update or delete on public.admin_audit_log
  for each row execute function public.forbid_mutation();

-- Create profile + private account for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'name', ''),
    split_part(coalesce(new.email, 'pengguna'), '@', 1),
    'Pengguna'
  );
  if char_length(v_name) < 2 then
    v_name := 'Pengguna';
  end if;

  insert into public.user_profiles (id, full_name, avatar_url, bio)
  values (
    new.id,
    left(v_name, 80),
    new.raw_user_meta_data->>'avatar_url',
    null
  )
  on conflict (id) do nothing;

  insert into public.user_accounts (user_id, accepted_tos_at)
  values (
    new.id,
    case when new.raw_user_meta_data->>'accepted_tos' = 'true' then now() else null end
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
