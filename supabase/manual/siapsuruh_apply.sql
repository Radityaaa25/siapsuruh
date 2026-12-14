-- ============================================================================
-- Siapsuruh — paket SQL manual untuk Supabase SQL Editor
-- Dibuat otomatis oleh scripts/build-supabase-bundle.mjs. Jangan diedit tangan.
--
-- Cara pakai:
--   1. Aktifkan extension PostGIS dan pg_cron di Dashboard > Database > Extensions.
--   2. Buka SQL Editor, tempel seluruh isi file ini, lalu Run sekali.
--   3. Daftarkan akun lewat aplikasi, lalu jadikan admin dengan blok di bagian akhir.
--
-- Paket ini idempoten untuk tabel/fungsi, tetapi policy dan trigger diasumsikan
-- dijalankan pada project baru. Jalankan sekali saja.
-- ============================================================================

begin;

do $$
begin
  execute 'create extension if not exists pgcrypto';
exception when others then
  raise notice 'pgcrypto tidak aktif: %', sqlerrm;
end $$;

do $$
begin
  execute 'create extension if not exists postgis';
exception when others then
  raise notice 'postgis tidak aktif, aktifkan lewat Dashboard > Database > Extensions: %', sqlerrm;
end $$;

do $$
begin
  execute 'create extension if not exists pg_cron';
exception when others then
  raise notice 'pg_cron tidak aktif, aktifkan lewat Dashboard > Database > Extensions: %', sqlerrm;
end $$;

-- ============================================================================
-- 20261206000100_schema.sql
-- ============================================================================
-- Siapsuruh v3.0 — core schema
-- Money is stored in whole rupiah (BIGINT). Never use floats for money.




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

-- ============================================================================
-- 20261206000200_rls.sql
-- ============================================================================
-- Siapsuruh v3.0 — RLS and explicit grants
-- RLS is enabled on every public table. Clients only receive the privileges
-- below; writes that move money or status go through RPCs.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_roles ar
    where ar.user_id = (select auth.uid())
      and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
  );
$$;

create or replace function public.is_job_party(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_admin()
    or exists (
      select 1
      from public.micro_jobs j
      where j.id = p_job_id
        and (j.requester_id = (select auth.uid()) or j.solver_id = (select auth.uid()))
    );
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_job_party(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_job_party(uuid) to authenticated;

revoke create on schema public from public, anon, authenticated;

revoke all on table
  public.user_profiles,
  public.user_accounts,
  public.job_categories,
  public.micro_jobs,
  public.job_locations_private,
  public.job_offers,
  public.job_proofs,
  public.job_messages,
  public.job_reviews,
  public.wallet_transactions,
  public.reports,
  public.disputes,
  public.ai_audit_log,
  public.notifications,
  public.push_subscriptions,
  public.admin_roles,
  public.admin_audit_log,
  public.app_settings
from anon, authenticated;

grant select on public.job_categories to anon, authenticated;
grant select on public.user_profiles to authenticated;
grant update (full_name, avatar_url, bio) on public.user_profiles to authenticated;
grant select on public.user_accounts to authenticated;
grant select on public.micro_jobs to authenticated;
grant select on public.job_locations_private to authenticated;
grant select on public.job_offers to authenticated;
grant select, insert on public.job_proofs to authenticated;
grant select, insert on public.job_messages to authenticated;
grant select, insert on public.job_reviews to authenticated;
grant select on public.wallet_transactions to authenticated;
grant select, insert on public.reports to authenticated;
grant select on public.disputes to authenticated;
grant select on public.ai_audit_log to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select on public.admin_roles to authenticated;
grant select on public.admin_audit_log to authenticated;
grant select on public.app_settings to authenticated;

alter table public.user_profiles enable row level security;
alter table public.user_accounts enable row level security;
alter table public.job_categories enable row level security;
alter table public.micro_jobs enable row level security;
alter table public.job_locations_private enable row level security;
alter table public.job_offers enable row level security;
alter table public.job_proofs enable row level security;
alter table public.job_messages enable row level security;
alter table public.job_reviews enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.reports enable row level security;
alter table public.disputes enable row level security;
alter table public.ai_audit_log enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.admin_roles enable row level security;
alter table public.admin_audit_log enable row level security;
alter table public.app_settings enable row level security;

-- Profiles
drop policy if exists profiles_read on public.user_profiles;
create policy profiles_read on public.user_profiles
  for select to authenticated
  using (true);

drop policy if exists profiles_update_self on public.user_profiles;
create policy profiles_update_self on public.user_profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Accounts
drop policy if exists accounts_read_self on public.user_accounts;
create policy accounts_read_self on public.user_accounts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Categories
drop policy if exists categories_read on public.job_categories;
create policy categories_read on public.job_categories
  for select to anon, authenticated
  using (true);

-- Jobs: open jobs are visible to everyone signed in; owners and solvers see
-- their own jobs. Private coordinates live in another table.
drop policy if exists jobs_read on public.micro_jobs;
create policy jobs_read on public.micro_jobs
  for select to authenticated
  using (
    status = 'open'
    or requester_id = (select auth.uid())
    or solver_id = (select auth.uid())
    or public.is_admin()
  );

-- Exact location: requester always, solver only after the job is funded.
drop policy if exists job_private_location_read on public.job_locations_private;
create policy job_private_location_read on public.job_locations_private
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or (
            j.solver_id = (select auth.uid())
            and j.status in ('funded','in_progress','submitted','disputed','completed')
          )
        )
    )
  );

-- Offers
drop policy if exists offers_read on public.job_offers;
create policy offers_read on public.job_offers
  for select to authenticated
  using (
    public.is_admin()
    or solver_id = (select auth.uid())
    or exists (
      select 1 from public.micro_jobs j
      where j.id = job_id and j.requester_id = (select auth.uid())
    )
  );

-- Proofs
drop policy if exists proofs_read on public.job_proofs;
create policy proofs_read on public.job_proofs
  for select to authenticated
  using (public.is_job_party(job_id));

drop policy if exists proofs_insert_solver on public.job_proofs;
create policy proofs_insert_solver on public.job_proofs
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and j.solver_id = (select auth.uid())
        and j.status in ('in_progress','submitted')
    )
  );

-- Chat
drop policy if exists messages_read on public.job_messages;
create policy messages_read on public.job_messages
  for select to authenticated
  using (public.is_job_party(job_id));

drop policy if exists messages_insert_party on public.job_messages;
create policy messages_insert_party on public.job_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and (j.requester_id = (select auth.uid()) or j.solver_id = (select auth.uid()))
        and j.status in ('funded','in_progress','submitted','disputed')
    )
  );

-- Reviews
drop policy if exists reviews_read on public.job_reviews;
create policy reviews_read on public.job_reviews
  for select to authenticated
  using (
    public.is_admin()
    or revealed_at is not null
    or reviewer_id = (select auth.uid())
    or reviewee_id = (select auth.uid())
  );

drop policy if exists reviews_insert_party on public.job_reviews;
create policy reviews_insert_party on public.job_reviews
  for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and reviewer_id <> reviewee_id
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and j.status = 'completed'
        and (j.requester_id = (select auth.uid()) or j.solver_id = (select auth.uid()))
    )
  );

-- Ledger
drop policy if exists ledger_read_self on public.wallet_transactions;
create policy ledger_read_self on public.wallet_transactions
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Reports
drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

drop policy if exists reports_insert_self on public.reports;
create policy reports_insert_self on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

-- Disputes
drop policy if exists disputes_read on public.disputes;
create policy disputes_read on public.disputes
  for select to authenticated
  using (public.is_job_party(job_id));

-- AI audit
drop policy if exists ai_audit_admin_read on public.ai_audit_log;
create policy ai_audit_admin_read on public.ai_audit_log
  for select to authenticated
  using (public.is_admin());

-- Notifications
drop policy if exists notifications_read_self on public.notifications;
create policy notifications_read_self on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_update_self on public.notifications;
create policy notifications_update_self on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Push subscriptions
drop policy if exists push_subscriptions_self on public.push_subscriptions;
create policy push_subscriptions_self on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Admin
drop policy if exists admin_roles_read on public.admin_roles;
create policy admin_roles_read on public.admin_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists admin_audit_read on public.admin_audit_log;
create policy admin_audit_read on public.admin_audit_log
  for select to authenticated
  using (public.is_admin());

-- Settings are readable by signed-in users so the client can hide disabled
-- actions; only RPCs/admin may write.
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings
  for select to authenticated
  using (true);

-- ============================================================================
-- 20261206000300_rpc.sql
-- ============================================================================
-- Siapsuruh v3.0 — RPCs for job, escrow, wallet and moderation flows.
-- All user-facing functions derive identity from auth.uid(). Internal_* helpers
-- are only executable by service_role (the AI route handler).

create or replace function public._setting_bool(p_key text, p_default boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(((select value from public.app_settings where key = p_key) #>> '{}')::boolean, p_default);
$$;

create or replace function public._setting_int(p_key text, p_default bigint)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(((select value from public.app_settings where key = p_key) #>> '{}')::bigint, p_default);
$$;

create or replace function public._notify(p_user_id uuid, p_kind text, p_payload jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, payload)
  values (p_user_id, p_kind, p_payload);
$$;

create or replace function public._system_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.user_accounts where is_system order by user_id limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Feed
-- ---------------------------------------------------------------------------

create or replace function public.nearby_jobs(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 2000,
  p_category text default null,
  p_cursor_distance_m double precision default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  title text,
  category text,
  job_mode text,
  area_label text,
  price_idr bigint,
  reward_points_offer integer,
  ai_checklist jsonb,
  lat double precision,
  lng double precision,
  distance_m double precision,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_point geography;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if (select auth.uid()) is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'JJ400 INVALID_LOCATION' using errcode = 'P0001';
  end if;
  if p_radius_m is null or p_radius_m < 100 or p_radius_m > 5000 then
    raise exception 'JJ400 INVALID_RADIUS' using errcode = 'P0001';
  end if;

  v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;

  return query
  select
    j.id,
    j.title,
    j.category,
    j.job_mode,
    j.area_label,
    j.price_idr,
    j.reward_points_offer,
    j.ai_checklist,
    st_y(j.geom_public::geometry),
    st_x(j.geom_public::geometry),
    st_distance(j.geom_public, v_point),
    j.created_at
  from public.micro_jobs j
  where j.status = 'open'
    and j.job_mode = 'offline'
    and j.geom_public is not null
    and (p_category is null or j.category = p_category)
    and st_dwithin(j.geom_public, v_point, p_radius_m)
    and (
      p_cursor_distance_m is null
      or p_cursor_created_at is null
      or p_cursor_id is null
      or st_distance(j.geom_public, v_point) > p_cursor_distance_m
      or (
        st_distance(j.geom_public, v_point) = p_cursor_distance_m
        and (
          j.created_at < p_cursor_created_at
          or (j.created_at = p_cursor_created_at and j.id < p_cursor_id)
        )
      )
    )
  order by 11 asc, j.created_at desc, j.id desc
  limit v_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal creation / publishing (server only)
-- ---------------------------------------------------------------------------

create or replace function public.internal_create_job(
  p_requester_id uuid,
  p_payload jsonb,
  p_audit jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_mode text := p_payload->>'job_mode';
  v_lat double precision := nullif(p_payload->>'lat', '')::double precision;
  v_lng double precision := nullif(p_payload->>'lng', '')::double precision;
  v_public geography;
  v_private geography;
  v_title text := nullif(p_payload->>'title', '');
  v_description text := nullif(p_payload->>'description', '');
  v_category text := nullif(p_payload->>'category', '');
  v_price bigint := nullif(p_payload->>'price_idr', '')::bigint;
  v_points integer := coalesce(nullif(p_payload->>'reward_points', '')::integer, 10);
  v_checklist jsonb := coalesce(p_payload->'checklist', '[]'::jsonb);
  v_expires timestamptz;
begin
  if v_mode not in ('offline','online') then
    raise exception 'JJ400 INVALID_MODE' using errcode = 'P0001';
  end if;
  if v_title is null or char_length(v_title) > 120 then
    raise exception 'JJ400 INVALID_TITLE' using errcode = 'P0001';
  end if;
  if v_description is null or char_length(v_description) > 500 then
    raise exception 'JJ400 INVALID_DESCRIPTION' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.job_categories where slug = v_category) then
    raise exception 'JJ400 INVALID_CATEGORY' using errcode = 'P0001';
  end if;

  if v_mode = 'offline' then
    if v_lat is null or v_lng is null then
      raise exception 'JJ400 LOCATION_REQUIRED' using errcode = 'P0001';
    end if;
    v_private := st_setsrid(st_makepoint(v_lng, v_lat), 4326)::geography;
    v_public := st_project(v_private, 200 + random() * 100, radians(random() * 360));
  end if;

  v_expires := now() + case when v_mode = 'offline' then interval '6 hours' else interval '24 hours' end;

  insert into public.micro_jobs (
    id, requester_id, title, raw_description, job_mode, category, area_label,
    geom_public, geohash5, price_idr, reward_points_offer, ai_checklist,
    ai_meta, status, expires_at
  ) values (
    v_id, p_requester_id, left(v_title, 120), left(v_description, 500), v_mode,
    v_category, nullif(p_payload->>'area_label', ''), v_public,
    case when v_public is null then null else st_geohash(v_public::geometry, 5) end,
    coalesce(v_price, 0), least(greatest(v_points, 0), 50), v_checklist,
    coalesce(p_payload->'ai_meta', '{}'::jsonb), 'pending_review', v_expires
  );

  if v_mode = 'offline' then
    insert into public.job_locations_private (job_id, geom, address_text)
    values (v_id, v_private, nullif(p_payload->>'address_text', ''));
  end if;

  insert into public.ai_audit_log (
    user_id, job_id, stage, input_hash, model, prompt_version, policy_version,
    decision, injection_suspected, latency_ms
  ) values (
    p_requester_id, v_id, 'analyze',
    coalesce(p_audit->>'input_hash', ''),
    coalesce(p_audit->>'model', 'fallback'),
    coalesce(p_audit->>'prompt_version', 'v3.0'),
    coalesce(p_audit->>'policy_version', '2026-12-a'),
    coalesce(nullif(p_audit->>'decision', ''), 'ok'),
    coalesce((p_audit->>'injection_suspected')::boolean, false),
    nullif(p_audit->>'latency_ms', '')::integer
  );

  return v_id;
end;
$$;

create or replace function public.internal_publish_job(
  p_job_id uuid,
  p_final jsonb,
  p_safety jsonb,
  p_audit jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_safe boolean := coalesce((p_safety->>'is_safe')::boolean, false);
  v_manual boolean := coalesce((p_safety->>'needs_manual_review')::boolean, false);
  v_injection boolean := coalesce((p_safety->>'injection_suspected')::boolean, false);
  v_decision text;
  v_status text;
  v_balance bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status not in ('pending_review','needs_review') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if not v_safe then
    v_decision := 'rejected';
    v_status := 'rejected';
  elsif v_manual or v_injection then
    v_decision := 'needs_review';
    v_status := 'needs_review';
  else
    v_decision := 'ok';
    v_status := 'open';
  end if;

  if v_status = 'open' then
    select wallet_balance_idr into v_balance
    from public.user_accounts where user_id = v_job.requester_id;
    if v_balance is null or v_balance < v_job.price_idr then
      raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
    end if;
  end if;

  update public.micro_jobs
  set
    title = left(coalesce(nullif(p_final->>'title', ''), title), 120),
    raw_description = left(coalesce(nullif(p_final->>'description', ''), raw_description), 500),
    job_mode = coalesce(nullif(p_final->>'job_mode', ''), job_mode),
    category = coalesce(nullif(p_final->>'category', ''), category),
    price_idr = coalesce(nullif(p_final->>'price_idr', '')::bigint, price_idr),
    reward_points_offer = coalesce(nullif(p_final->>'reward_points', '')::integer, reward_points_offer),
    ai_checklist = coalesce(p_final->'checklist', ai_checklist),
    status = v_status
  where id = p_job_id;

  insert into public.ai_audit_log (
    user_id, job_id, stage, input_hash, model, prompt_version, policy_version,
    decision, injection_suspected, latency_ms
  ) values (
    v_job.requester_id, p_job_id, 'publish_recheck',
    coalesce(p_audit->>'input_hash', ''),
    coalesce(p_audit->>'model', 'fallback'),
    coalesce(p_audit->>'prompt_version', 'v3.0'),
    coalesce(p_audit->>'policy_version', '2026-12-a'),
    v_decision, v_injection,
    nullif(p_audit->>'latency_ms', '')::integer
  );

  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Escrow helpers
-- ---------------------------------------------------------------------------

create or replace function public._lock_escrow(
  p_job_id uuid,
  p_solver_id uuid,
  p_requester_id uuid,
  p_amount_idr bigint,
  p_idem_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet bigint;
  v_escrow bigint;
begin
  if exists (select 1 from public.wallet_transactions where idempotency_key = p_idem_key) then
    return;
  end if;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - p_amount_idr,
      escrow_balance_idr = escrow_balance_idr + p_amount_idr
  where user_id = p_requester_id
    and wallet_balance_idr >= p_amount_idr
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_requester_id, p_job_id, 'escrow_lock', -p_amount_idr, p_amount_idr,
    v_wallet, v_escrow, p_idem_key
  );
end;
$$;

create or replace function public._release_escrow(
  p_job_id uuid,
  p_idem_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_fee bigint;
  v_payout bigint;
  v_fee_pct bigint;
  v_system uuid := public._system_user_id();
  v_req_wallet bigint;
  v_req_escrow bigint;
  v_solver_wallet bigint;
  v_solver_escrow bigint;
  v_system_wallet bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status = 'completed' then
    return;
  end if;
  if v_job.status not in ('submitted','disputed') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);
  v_fee_pct := public._setting_int('platform_fee_pct', 0);
  v_fee := (v_amount * v_fee_pct) / 100;
  v_payout := v_amount - v_fee;

  update public.user_accounts
  set escrow_balance_idr = escrow_balance_idr - v_amount
  where user_id = v_job.requester_id
    and escrow_balance_idr >= v_amount
  returning wallet_balance_idr, escrow_balance_idr into v_req_wallet, v_req_escrow;

  if not found then
    raise exception 'JJ409 ESCROW_MISMATCH' using errcode = 'P0001';
  end if;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr + v_payout,
      reward_points = reward_points + v_job.reward_points_offer
  where user_id = v_job.solver_id
  returning wallet_balance_idr, escrow_balance_idr into v_solver_wallet, v_solver_escrow;

  if not found then
    raise exception 'JJ409 SOLVER_MISSING' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.requester_id, p_job_id, 'job_payout', 0, -v_amount,
    v_req_wallet, v_req_escrow, p_idem_key || ':req'
  ) on conflict (idempotency_key) do nothing;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.solver_id, p_job_id, 'job_payout', v_payout, 0, v_job.reward_points_offer,
    v_solver_wallet, v_solver_escrow, p_idem_key || ':solver'
  ) on conflict (idempotency_key) do nothing;

  if v_fee > 0 then
    if v_system is null then
      raise exception 'JJ500 SYSTEM_ACCOUNT_MISSING' using errcode = 'P0001';
    end if;
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_fee
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, p_job_id, 'platform_fee', v_fee, 0,
      v_system_wallet, 0, p_idem_key || ':fee'
    ) on conflict (idempotency_key) do nothing;
  end if;

  update public.micro_jobs
  set status = 'completed', completed_at = now()
  where id = p_job_id;

  update public.user_profiles
  set completed_jobs = completed_jobs + 1,
      level = case
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 1000
          and coalesce(avg_rating, 0) >= 4.5 then 'gold'
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 300
          and completed_jobs + 1 >= 5 then 'silver'
        else level
      end
  where id = v_job.solver_id;

  perform public._notify(
    v_job.solver_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'payout_idr', v_payout)
  );
  perform public._notify(
    v_job.requester_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );
end;
$$;

create or replace function public._refund_escrow(
  p_job_id uuid,
  p_idem_key text,
  p_compensation_idr bigint default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_refund bigint;
  v_comp bigint := greatest(coalesce(p_compensation_idr, 0), 0);
  v_req_wallet bigint;
  v_req_escrow bigint;
  v_solver_wallet bigint;
  v_solver_escrow bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status not in ('funded','in_progress','submitted','disputed') then
    return;
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);
  v_comp := least(v_comp, v_amount);
  v_refund := v_amount - v_comp;

  update public.user_accounts
  set escrow_balance_idr = escrow_balance_idr - v_amount,
      wallet_balance_idr = wallet_balance_idr + v_refund
  where user_id = v_job.requester_id
    and escrow_balance_idr >= v_amount
  returning wallet_balance_idr, escrow_balance_idr into v_req_wallet, v_req_escrow;

  if not found then
    raise exception 'JJ409 ESCROW_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.requester_id, p_job_id, 'escrow_refund', v_refund, -v_amount,
    v_req_wallet, v_req_escrow, p_idem_key || ':refund'
  ) on conflict (idempotency_key) do nothing;

  if v_comp > 0 and v_job.solver_id is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_comp
    where user_id = v_job.solver_id
    returning wallet_balance_idr, escrow_balance_idr into v_solver_wallet, v_solver_escrow;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_job.solver_id, p_job_id, 'cancel_compensation', v_comp, 0,
      v_solver_wallet, v_solver_escrow, p_idem_key || ':comp'
    ) on conflict (idempotency_key) do nothing;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Claim / negotiation
-- ---------------------------------------------------------------------------

create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  update public.micro_jobs
  set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
  where id = p_job_id;

  perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
  );
  perform public._notify(
    v_uid,
    'job_funded',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
  );

  return query select p_job_id, 'funded'::text, v_amount;
end;
$$;

create or replace function public.submit_offer(
  p_job_id uuid,
  p_amount_idr bigint,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_existing uuid;
  v_round int;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_OFFER_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_amount_idr < (v_job.price_idr * 50) / 100 or p_amount_idr > (v_job.price_idr * 150) / 100 then
    raise exception 'JJ400 OFFER_OUT_OF_RANGE' using errcode = 'P0001';
  end if;

  select id into v_existing
  from public.job_offers
  where job_id = p_job_id and solver_id = v_uid and status = 'pending'
  order by created_at desc limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_round
  from public.job_offers
  where job_id = p_job_id and solver_id = v_uid;
  if v_round >= 3 then
    raise exception 'JJ409 OFFER_ROUNDS_EXCEEDED' using errcode = 'P0001';
  end if;
  v_round := v_round + 1;

  insert into public.job_offers (job_id, solver_id, offered_price_idr, message, round)
  values (p_job_id, v_uid, p_amount_idr, left(coalesce(p_message, ''), 280), v_round)
  returning id into v_id;

  update public.micro_jobs set status = 'negotiating' where id = p_job_id and status = 'open';

  perform public._notify(
    v_job.requester_id,
    'offer_received',
    jsonb_build_object('job_id', p_job_id, 'offer_id', v_id, 'amount_idr', p_amount_idr)
  );

  return v_id;
end;
$$;

create or replace function public.respond_offer(
  p_offer_id uuid,
  p_accept boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_offer public.job_offers%rowtype;
  v_job public.micro_jobs%rowtype;
  v_remaining int;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_offer from public.job_offers where id = p_offer_id for update;
  if not found then
    raise exception 'JJ404 OFFER_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = v_offer.job_id for update;
  if v_job.requester_id <> v_uid then
    raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
  end if;
  if v_offer.status <> 'pending' then
    raise exception 'JJ409 OFFER_ALREADY_HANDLED' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_accept then
    update public.job_offers set status = 'accepted' where id = p_offer_id;
    update public.job_offers set status = 'rejected'
      where job_id = v_job.id and id <> p_offer_id and status = 'pending';

    update public.micro_jobs
    set status = 'funded', solver_id = v_offer.solver_id,
        agreed_price_idr = v_offer.offered_price_idr, funded_at = now()
    where id = v_job.id;

    perform public._lock_escrow(
      v_job.id, v_offer.solver_id, v_job.requester_id,
      v_offer.offered_price_idr, 'offer:' || p_offer_id::text
    );

    perform public._notify(
      v_offer.solver_id,
      'offer_accepted',
      jsonb_build_object('job_id', v_job.id, 'offer_id', p_offer_id)
    );
    return 'funded';
  end if;

  update public.job_offers set status = 'rejected' where id = p_offer_id;

  select count(*) into v_remaining
  from public.job_offers where job_id = v_job.id and status = 'pending';
  if v_remaining = 0 then
    update public.micro_jobs set status = 'open' where id = v_job.id;
  end if;

  perform public._notify(
    v_offer.solver_id,
    'offer_rejected',
    jsonb_build_object('job_id', v_job.id, 'offer_id', p_offer_id)
  );
  return 'rejected';
end;
$$;

-- ---------------------------------------------------------------------------
-- Work lifecycle
-- ---------------------------------------------------------------------------

create or replace function public.start_job(
  p_job_id uuid,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy_m numeric default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_private public.job_locations_private%rowtype;
  v_point geography;
  v_radius bigint := public._setting_int('checkin_radius_m', 150);
  v_max_accuracy bigint := public._setting_int('checkin_max_accuracy_m', 100);
  v_distance double precision;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'in_progress' or v_job.status = 'submitted' then
    return v_job.status;
  end if;
  if v_job.status <> 'funded' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if v_job.job_mode = 'offline' then
    if p_lat is null or p_lng is null or p_accuracy_m is null then
      raise exception 'JJ400 CHECKIN_REQUIRED' using errcode = 'P0001';
    end if;
    if p_accuracy_m > v_max_accuracy then
      raise exception 'JJ422 ACCURACY_TOO_LOW' using errcode = 'P0001';
    end if;

    select * into v_private from public.job_locations_private where job_id = p_job_id;
    if not found then
      raise exception 'JJ409 PRIVATE_LOCATION_MISSING' using errcode = 'P0001';
    end if;

    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    v_distance := st_distance(v_point, v_private.geom);
    if v_distance > v_radius then
      raise exception 'JJ422 OUT_OF_RANGE' using errcode = 'P0001';
    end if;

    insert into public.job_proofs (
      job_id, uploader_id, kind, checkin_geom, accuracy_m
    ) values (
      p_job_id, v_uid, 'gps_checkin', v_point, p_accuracy_m
    );
  end if;

  update public.micro_jobs
  set status = 'in_progress', started_at = now()
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_started',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'in_progress';
end;
$$;

create or replace function public.submit_job(
  p_job_id uuid,
  p_checklist jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'submitted' then
    return 'submitted';
  end if;
  if v_job.status <> 'in_progress' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_checklist is not null and exists (
    select 1
    from jsonb_array_elements(p_checklist) item
    where not coalesce((item->>'done')::boolean, false)
  ) then
    raise exception 'JJ422 CHECKLIST_INCOMPLETE' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.job_proofs
    where job_id = p_job_id and kind in ('photo','file')
  ) then
    raise exception 'JJ422 PROOF_REQUIRED' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = 'submitted',
      submitted_at = now(),
      checklist_state = coalesce(p_checklist, checklist_state)
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_submitted',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'submitted';
end;
$$;

create or replace function public.request_revision(
  p_job_id uuid,
  p_note text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'JJ400 NOTE_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.requester_id <> v_uid then
    raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
  end if;
  if v_job.status <> 'submitted' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_job.revision_count >= 1 then
    raise exception 'JJ409 REVISION_LIMIT' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = 'in_progress', submitted_at = null, revision_count = revision_count + 1
  where id = p_job_id;

  perform public._notify(
    v_job.solver_id,
    'revision_requested',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'note', left(p_note, 280))
  );

  return 'in_progress';
end;
$$;

create or replace function public.open_dispute(
  p_job_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.requester_id <> v_uid then
    raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
  end if;
  if v_job.status <> 'submitted' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_job.submitted_at is not null and v_job.submitted_at < now() - interval '24 hours' then
    raise exception 'JJ409 DISPUTE_WINDOW_CLOSED' using errcode = 'P0001';
  end if;

  insert into public.disputes (job_id, opened_by, reason)
  values (p_job_id, v_uid, left(coalesce(p_reason, 'Lainnya'), 280))
  returning id into v_id;

  update public.micro_jobs set status = 'disputed' where id = p_job_id;

  perform public._notify(
    v_job.solver_id,
    'dispute_opened',
    jsonb_build_object('job_id', p_job_id, 'dispute_id', v_id)
  );

  return v_id;
end;
$$;

create or replace function public.confirm_job(p_job_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.requester_id <> v_uid then
    raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
  end if;
  if v_job.status = 'completed' then
    return 'completed';
  end if;
  if v_job.status <> 'submitted' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  perform public._release_escrow(p_job_id, 'confirm:' || p_job_id::text);
  return 'completed';
end;
$$;

create or replace function public.cancel_job(
  p_job_id uuid,
  p_reason text default null,
  p_idem_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_comp bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'cancel:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
  v_status text;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_uid <> v_job.requester_id
     and (v_job.solver_id is null or v_uid <> v_job.solver_id) then
    raise exception 'JJ403 NOT_JOB_PARTY' using errcode = 'P0001';
  end if;
  if v_job.status in ('cancelled','expired','completed') then
    return v_job.status;
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.status in ('open','negotiating') then
    if v_uid <> v_job.requester_id then
      raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
    end if;
    v_status := 'cancelled';
  elsif v_job.status = 'funded' then
    if v_uid = v_job.requester_id then
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'cancelled';
    else
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'open';
    end if;
  elsif v_job.status = 'in_progress' then
    if v_uid = v_job.requester_id then
      v_comp := least((v_amount * 20) / 100, 15000);
      perform public._refund_escrow(p_job_id, v_key, v_comp);
      v_status := 'cancelled';
      update public.user_accounts
      set cancelled_jobs = cancelled_jobs + 1
      where user_id = v_uid;
    else
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'open';
      update public.user_accounts
      set cancelled_jobs = cancelled_jobs + 1
      where user_id = v_uid;
    end if;
  else
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = v_status,
      cancelled_at = case when v_status = 'cancelled' then now() else null end,
      cancel_reason = case when v_status = 'cancelled' then left(coalesce(p_reason, 'Dibatalkan'), 280) else cancel_reason end,
      solver_id = case when v_status = 'open' then null else solver_id end,
      agreed_price_idr = case when v_status = 'open' then null else agreed_price_idr end,
      funded_at = case when v_status = 'open' then null else funded_at end,
      started_at = case when v_status = 'open' then null else started_at end
  where id = p_job_id;

  perform public._notify(
    case when v_uid = v_job.requester_id then v_job.solver_id else v_job.requester_id end,
    'job_cancelled',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'status', v_status)
  );

  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Wallet
-- ---------------------------------------------------------------------------

create or replace function public.redeem_points(
  p_points integer,
  p_idem_key text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_min integer := public._setting_int('min_redeem_points', 500)::integer;
  v_value_per_point bigint := public._setting_int('point_value_idr', 10);
  v_value bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_points int;
  v_key text := coalesce(nullif(p_idem_key, ''), 'redeem:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_points is null or p_points < v_min or p_points % 100 <> 0 then
    raise exception 'JJ400 INVALID_POINTS' using errcode = 'P0001';
  end if;

  update public.user_accounts
  set reward_points = reward_points - p_points,
      wallet_balance_idr = wallet_balance_idr + (p_points * v_value_per_point)
  where user_id = v_uid and reward_points >= p_points
  returning wallet_balance_idr, escrow_balance_idr, reward_points
  into v_wallet, v_escrow, v_points;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_POINTS' using errcode = 'P0001';
  end if;

  v_value := p_points * v_value_per_point;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'point_redeem', v_value, 0, -p_points,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'points_redeemed',
    jsonb_build_object('points', p_points, 'value_idr', v_value)
  );

  return v_value;
end;
$$;

create or replace function public.request_withdrawal(
  p_amount_idr bigint,
  p_idem_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_wallet bigint;
  v_escrow bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'withdraw:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_withdraw', false) then
    raise exception 'JJ503 WITHDRAWALS_PAUSED' using errcode = 'P0001';
  end if;
  if p_amount_idr is null or p_amount_idr <= 0 then
    raise exception 'JJ400 INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - p_amount_idr
  where user_id = v_uid and wallet_balance_idr >= p_amount_idr
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'withdrawal', -p_amount_idr, 0,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'withdrawal_requested',
    jsonb_build_object('amount_idr', p_amount_idr)
  );

  return 'requested';
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin dispute resolution
-- ---------------------------------------------------------------------------

create or replace function public.resolve_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_solver_share_pct integer default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_dispute public.disputes%rowtype;
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_solver_share bigint;
  v_requester_share bigint;
  v_req_wallet bigint;
  v_req_escrow bigint;
  v_solver_wallet bigint;
  v_solver_escrow bigint;
  v_before jsonb;
  v_status text;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_resolution not in ('release','refund','split') then
    raise exception 'JJ400 INVALID_RESOLUTION' using errcode = 'P0001';
  end if;

  select * into v_dispute from public.disputes where id = p_dispute_id for update;
  if not found then
    raise exception 'JJ404 DISPUTE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_dispute.resolved_at is not null then
    raise exception 'JJ409 DISPUTE_ALREADY_RESOLVED' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = v_dispute.job_id for update;
  v_before := to_jsonb(v_job);
  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if p_resolution = 'release' then
    perform public._release_escrow(v_job.id, 'dispute-release:' || p_dispute_id::text);
    v_status := 'completed';
  elsif p_resolution = 'refund' then
    perform public._refund_escrow(v_job.id, 'dispute-refund:' || p_dispute_id::text, 0);
    update public.micro_jobs set status = 'cancelled', cancelled_at = now() where id = v_job.id;
    v_status := 'cancelled';
  else
    if p_solver_share_pct is null or p_solver_share_pct < 0 or p_solver_share_pct > 100 then
      raise exception 'JJ400 INVALID_SPLIT' using errcode = 'P0001';
    end if;
    v_solver_share := (v_amount * p_solver_share_pct) / 100;
    v_requester_share := v_amount - v_solver_share;

    update public.user_accounts
    set escrow_balance_idr = escrow_balance_idr - v_amount,
        wallet_balance_idr = wallet_balance_idr + v_requester_share
    where user_id = v_job.requester_id and escrow_balance_idr >= v_amount
    returning wallet_balance_idr, escrow_balance_idr into v_req_wallet, v_req_escrow;

    if not found then
      raise exception 'JJ409 ESCROW_MISMATCH' using errcode = 'P0001';
    end if;

    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_solver_share
    where user_id = v_job.solver_id
    returning wallet_balance_idr, escrow_balance_idr into v_solver_wallet, v_solver_escrow;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_job.requester_id, v_job.id, 'dispute_adjustment', v_requester_share, -v_amount,
      v_req_wallet, v_req_escrow, 'dispute-split:' || p_dispute_id::text || ':req'
    ) on conflict (idempotency_key) do nothing;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_job.solver_id, v_job.id, 'dispute_adjustment', v_solver_share, 0,
      v_solver_wallet, v_solver_escrow, 'dispute-split:' || p_dispute_id::text || ':solver'
    ) on conflict (idempotency_key) do nothing;

    update public.micro_jobs set status = 'completed', completed_at = now() where id = v_job.id;
    v_status := 'completed';
  end if;

  update public.disputes
  set resolution = p_resolution,
      solver_share_pct = p_solver_share_pct,
      resolved_by = v_admin,
      resolved_at = now()
  where id = p_dispute_id;

  insert into public.admin_audit_log (admin_id, action, target_type, target_id, before, after)
  values (
    v_admin, 'resolve_dispute', 'dispute', p_dispute_id, v_before,
    jsonb_build_object('resolution', p_resolution, 'solver_share_pct', p_solver_share_pct, 'status', v_status)
  );

  perform public._notify(
    v_job.requester_id,
    'dispute_resolved',
    jsonb_build_object('job_id', v_job.id, 'resolution', p_resolution)
  );
  perform public._notify(
    v_job.solver_id,
    'dispute_resolved',
    jsonb_build_object('job_id', v_job.id, 'resolution', p_resolution)
  );

  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.nearby_jobs(double precision, double precision, integer, text, double precision, timestamptz, uuid, integer) from public, anon;
revoke all on function public.claim_job(uuid, text) from public, anon;
revoke all on function public.submit_offer(uuid, bigint, text) from public, anon;
revoke all on function public.respond_offer(uuid, boolean) from public, anon;
revoke all on function public.start_job(uuid, double precision, double precision, numeric) from public, anon;
revoke all on function public.submit_job(uuid, jsonb) from public, anon;
revoke all on function public.request_revision(uuid, text) from public, anon;
revoke all on function public.open_dispute(uuid, text) from public, anon;
revoke all on function public.confirm_job(uuid) from public, anon;
revoke all on function public.cancel_job(uuid, text, text) from public, anon;
revoke all on function public.redeem_points(integer, text) from public, anon;
revoke all on function public.request_withdrawal(bigint, text) from public, anon;
revoke all on function public.resolve_dispute(uuid, text, integer) from public, anon;

grant execute on function public.nearby_jobs(double precision, double precision, integer, text, double precision, timestamptz, uuid, integer) to authenticated;
grant execute on function public.claim_job(uuid, text) to authenticated;
grant execute on function public.submit_offer(uuid, bigint, text) to authenticated;
grant execute on function public.respond_offer(uuid, boolean) to authenticated;
grant execute on function public.start_job(uuid, double precision, double precision, numeric) to authenticated;
grant execute on function public.submit_job(uuid, jsonb) to authenticated;
grant execute on function public.request_revision(uuid, text) to authenticated;
grant execute on function public.open_dispute(uuid, text) to authenticated;
grant execute on function public.confirm_job(uuid) to authenticated;
grant execute on function public.cancel_job(uuid, text, text) to authenticated;
grant execute on function public.redeem_points(integer, text) to authenticated;
grant execute on function public.request_withdrawal(bigint, text) to authenticated;
grant execute on function public.resolve_dispute(uuid, text, integer) to authenticated;

revoke all on function public.internal_create_job(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.internal_publish_job(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._lock_escrow(uuid, uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public._release_escrow(uuid, text) from public, anon, authenticated;
revoke all on function public._refund_escrow(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public._notify(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public._system_user_id() from public, anon, authenticated;

grant execute on function public.internal_create_job(uuid, jsonb, jsonb) to service_role;
grant execute on function public.internal_publish_job(uuid, jsonb, jsonb, jsonb) to service_role;

-- ============================================================================
-- 20261206000400_cron.sql
-- ============================================================================
-- Siapsuruh v3.0 — scheduled maintenance (pg_cron)
-- Safe to apply when pg_cron is unavailable: schedules are only registered
-- inside a guarded block.

create or replace function public.expire_open_jobs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.micro_jobs
  set status = 'expired'
  where status = 'open' and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.auto_release_submitted_jobs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job record;
  v_count integer := 0;
begin
  for v_job in
    select id from public.micro_jobs
    where status = 'submitted'
      and submitted_at is not null
      and submitted_at < now() - interval '24 hours'
    for update skip locked
  loop
    perform public._release_escrow(v_job.id, 'auto-release:' || v_job.id::text);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.reveal_due_reviews()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.job_reviews
  set revealed_at = now()
  where revealed_at is null
    and created_at < now() - interval '72 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Returns the number of accounts whose balances do not match the ledger.
create or replace function public.reconcile_wallets()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from (
    select a.user_id
    from public.user_accounts a
    left join public.wallet_transactions t on t.user_id = a.user_id
    group by a.user_id, a.wallet_balance_idr, a.escrow_balance_idr
    having a.wallet_balance_idr <> coalesce(sum(t.amount_idr), 0)
        or a.escrow_balance_idr <> coalesce(sum(t.escrow_delta_idr), 0)
  ) mismatch;
$$;

revoke all on function public.expire_open_jobs() from public, anon, authenticated;
revoke all on function public.auto_release_submitted_jobs() from public, anon, authenticated;
revoke all on function public.reveal_due_reviews() from public, anon, authenticated;
revoke all on function public.reconcile_wallets() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jj-expire-open-jobs', '*/5 * * * *', 'select public.expire_open_jobs();');
    perform cron.schedule('jj-auto-release', '*/10 * * * *', 'select public.auto_release_submitted_jobs();');
    perform cron.schedule('jj-reveal-reviews', '15 * * * *', 'select public.reveal_due_reviews();');
    perform cron.schedule('jj-reconcile-wallets', '30 2 * * *', 'select public.reconcile_wallets();');
  end if;
end;
$$;

-- ============================================================================
-- 20261206000500_realtime_storage.sql
-- ============================================================================
-- Siapsuruh v3.0 — Realtime channel and Storage policies.
-- Guarded so the migration also applies to a plain Postgres instance.

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'drop policy if exists jj_realtime_read on realtime.messages';
    execute $policy$
      create policy jj_realtime_read on realtime.messages
      for select to authenticated
      using (
        realtime.topic() = 'jobs:online'
        or realtime.topic() like 'jobs:cell:%'
        or realtime.topic() = 'user:' || (select auth.uid())::text
        or (
          realtime.topic() like 'job:%:chat'
          and public.is_job_party(
            nullif(split_part(realtime.topic(), ':', 2), '')::uuid
          )
        )
      )
    $policy$;

    execute 'drop policy if exists jj_realtime_write on realtime.messages';
    execute $policy$
      create policy jj_realtime_write on realtime.messages
      for insert to authenticated
      with check (
        realtime.topic() = 'jobs:online'
        or realtime.topic() like 'jobs:cell:%'
        or realtime.topic() = 'user:' || (select auth.uid())::text
        or (
          realtime.topic() like 'job:%:chat'
          and public.is_job_party(
            nullif(split_part(realtime.topic(), ':', 2), '')::uuid
          )
        )
      )
    $policy$;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'proofs', 'proofs', false, 26214400,
      array['image/jpeg','image/png','image/webp','application/pdf','application/zip',
            'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'video/mp4','text/plain']
    )
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

    insert into storage.buckets (id, name, public)
    values ('avatars', 'avatars', true)
    on conflict (id) do update set public = true;

    execute 'drop policy if exists jj_proofs_read on storage.objects';
    execute $policy$
      create policy jj_proofs_read on storage.objects
      for select to authenticated
      using (
        bucket_id = 'proofs'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;

    execute 'drop policy if exists jj_proofs_insert on storage.objects';
    execute $policy$
      create policy jj_proofs_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'proofs'
        and exists (
          select 1 from public.micro_jobs j
          where j.id = (storage.foldername(name))[1]::uuid
            and j.solver_id = (select auth.uid())
            and j.status in ('in_progress','submitted')
        )
      )
    $policy$;

    execute 'drop policy if exists jj_avatars_read on storage.objects';
    execute $policy$
      create policy jj_avatars_read on storage.objects
      for select to public
      using (bucket_id = 'avatars')
    $policy$;

    execute 'drop policy if exists jj_avatars_insert on storage.objects';
    execute $policy$
      create policy jj_avatars_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
    $policy$;
  end if;
end;
$$;

-- ============================================================================
-- 20261211000100_cod_commission.sql
-- ============================================================================
-- COD commission, debt, and payout settlement.

alter table public.user_accounts
  add column if not exists cod_debt_idr bigint not null default 0 check (cod_debt_idr >= 0);

alter table public.micro_jobs
  add column if not exists payment_method text not null default 'escrow'
    check (payment_method in ('escrow','cod')),
  add column if not exists commission_idr bigint not null default 0,
  add column if not exists cod_confirmed_at timestamptz;

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_tx_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_tx_type_check check (tx_type in (
    'topup','escrow_lock','escrow_refund','job_payout','platform_fee',
    'cancel_compensation','point_redeem','withdrawal','dispute_adjustment',
    'cod_commission','cod_debt_settle'
  ));

insert into public.app_settings (key, value) values
  ('cod_commission_pct', '10'::jsonb),
  ('cod_commission_min_idr', '0'::jsonb),
  ('cod_min_idr', '10000'::jsonb),
  ('cod_max_idr', '500000'::jsonb),
  ('cod_debt_limit_idr', '100000'::jsonb),
  ('cod_min_account_age_days', '1'::jsonb),
  ('cod_min_completed_jobs', '0'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function public._cod_eligible(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.user_accounts where user_id = p_user_id and is_system)
    and exists (
      select 1
      from auth.users u
      where u.id = p_user_id
        and u.email_confirmed_at is not null
        and u.created_at <= now()
          - make_interval(days => public._setting_int('cod_min_account_age_days', 1)::int)
    )
    and coalesce((select completed_jobs from public.user_profiles where id = p_user_id), 0)
      >= public._setting_int('cod_min_completed_jobs', 0)
    and not exists (
      select 1 from public.user_accounts
      where user_id = p_user_id and suspended_until is not null and suspended_until > now()
    )
    and coalesce((select cod_debt_idr from public.user_accounts where user_id = p_user_id), 0)
      < public._setting_int('cod_debt_limit_idr', 100000);
$$;

create or replace function public._settle_cod_debt(p_user_id uuid, p_amount bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt bigint;
  v_pay bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_system uuid := public._system_user_id();
  v_system_wallet bigint;
begin
  if p_amount is null or p_amount <= 0 then
    return coalesce(p_amount, 0);
  end if;
  select cod_debt_idr, wallet_balance_idr, escrow_balance_idr
  into v_debt, v_wallet, v_escrow
  from public.user_accounts where user_id = p_user_id for update;
  if v_debt is null or v_debt = 0 then
    return p_amount;
  end if;
  v_pay := least(v_debt, p_amount);
  if v_pay <= 0 then
    return p_amount;
  end if;
  update public.user_accounts
  set cod_debt_idr = cod_debt_idr - v_pay
  where user_id = p_user_id;
  if v_system is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_pay
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, 'cod_debt_settle', v_pay, 0,
      v_system_wallet, 0, 'cod-debt-sys:' || gen_random_uuid()
    );
  end if;
  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_user_id, 'cod_debt_settle', -v_pay, 0,
    v_wallet, v_escrow, 'cod-debt:' || gen_random_uuid()
  );
  return p_amount - v_pay;
end;
$$;

create or replace function public._settle_cod_debt_from_wallet(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_pay bigint;
  v_system uuid := public._system_user_id();
  v_system_wallet bigint;
begin
  select cod_debt_idr, wallet_balance_idr, escrow_balance_idr
  into v_debt, v_wallet, v_escrow
  from public.user_accounts where user_id = p_user_id for update;
  if v_debt is null or v_debt = 0 or v_wallet <= 0 then
    return;
  end if;
  v_pay := least(v_debt, v_wallet);
  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - v_pay,
      cod_debt_idr = cod_debt_idr - v_pay
  where user_id = p_user_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;
  if v_system is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_pay
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, 'cod_debt_settle', v_pay, 0,
      v_system_wallet, 0, 'cod-debt-wd-sys:' || gen_random_uuid()
    );
  end if;
  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_user_id, 'cod_debt_settle', -v_pay, 0,
    v_wallet, v_escrow, 'cod-debt-wd:' || gen_random_uuid()
  );
end;
$$;

create or replace function public._complete_cod(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_pct bigint;
  v_fee bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_paid bigint;
  v_debt_add bigint;
  v_system uuid := public._system_user_id();
  v_system_wallet bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status = 'completed' then
    return;
  end if;
  if v_job.status <> 'submitted' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);
  v_pct := public._setting_int('cod_commission_pct', 10);
  v_fee := greatest(
    (v_amount * v_pct) / 100,
    public._setting_int('cod_commission_min_idr', 0)
  );

  select wallet_balance_idr, escrow_balance_idr
  into v_wallet, v_escrow
  from public.user_accounts where user_id = v_job.solver_id for update;
  if v_wallet is null then
    raise exception 'JJ409 SOLVER_MISSING' using errcode = 'P0001';
  end if;

  v_paid := least(v_wallet, v_fee);
  v_debt_add := v_fee - v_paid;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - v_paid,
      cod_debt_idr = cod_debt_idr + v_debt_add,
      reward_points = reward_points + v_job.reward_points_offer
  where user_id = v_job.solver_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if v_system is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_fee
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, p_job_id, 'platform_fee', v_fee, 0,
      v_system_wallet, 0, 'cod-fee:' || p_job_id::text
    ) on conflict (idempotency_key) do nothing;
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.solver_id, p_job_id, 'cod_commission', -v_paid, 0, v_job.reward_points_offer,
    v_wallet, v_escrow, 'cod-commission:' || p_job_id::text
  ) on conflict (idempotency_key) do nothing;

  update public.micro_jobs
  set status = 'completed',
      completed_at = now(),
      cod_confirmed_at = now(),
      commission_idr = v_fee
  where id = p_job_id;

  update public.user_profiles
  set completed_jobs = completed_jobs + 1,
      level = case
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 1000
          and coalesce(avg_rating, 0) >= 4.5 then 'gold'
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 300
          and completed_jobs + 1 >= 5 then 'silver'
        else level
      end
  where id = v_job.solver_id;

  perform public._notify(
    v_job.solver_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'commission_idr', v_fee)
  );
  perform public._notify(
    v_job.requester_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );
end;
$$;

create or replace function public.internal_create_job(
  p_requester_id uuid,
  p_payload jsonb,
  p_audit jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_mode text := p_payload->>'job_mode';
  v_payment text := coalesce(nullif(p_payload->>'payment_method', ''), 'escrow');
  v_lat double precision := nullif(p_payload->>'lat', '')::double precision;
  v_lng double precision := nullif(p_payload->>'lng', '')::double precision;
  v_public geography;
  v_private geography;
  v_title text := nullif(p_payload->>'title', '');
  v_description text := nullif(p_payload->>'description', '');
  v_category text := nullif(p_payload->>'category', '');
  v_price bigint := nullif(p_payload->>'price_idr', '')::bigint;
  v_points integer := coalesce(nullif(p_payload->>'reward_points', '')::integer, 10);
  v_checklist jsonb := coalesce(p_payload->'checklist', '[]'::jsonb);
  v_expires timestamptz;
begin
  if v_mode not in ('offline','online') then
    raise exception 'JJ400 INVALID_MODE' using errcode = 'P0001';
  end if;
  if v_payment not in ('escrow','cod') then
    raise exception 'JJ400 INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;
  if v_title is null or char_length(v_title) > 120 then
    raise exception 'JJ400 INVALID_TITLE' using errcode = 'P0001';
  end if;
  if v_description is null or char_length(v_description) > 500 then
    raise exception 'JJ400 INVALID_DESCRIPTION' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.job_categories where slug = v_category) then
    raise exception 'JJ400 INVALID_CATEGORY' using errcode = 'P0001';
  end if;
  if v_payment = 'cod' then
    if v_mode <> 'offline' then
      raise exception 'JJ400 COD_OFFLINE_ONLY' using errcode = 'P0001';
    end if;
    if v_price is null
       or v_price < public._setting_int('cod_min_idr', 10000)
       or v_price > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
  end if;

  if v_mode = 'offline' then
    if v_lat is null or v_lng is null then
      raise exception 'JJ400 LOCATION_REQUIRED' using errcode = 'P0001';
    end if;
    v_private := st_setsrid(st_makepoint(v_lng, v_lat), 4326)::geography;
    v_public := st_project(v_private, 200 + random() * 100, radians(random() * 360));
  end if;

  v_expires := now() + case when v_mode = 'offline' then interval '6 hours' else interval '24 hours' end;

  insert into public.micro_jobs (
    id, requester_id, title, raw_description, job_mode, category, area_label,
    geom_public, geohash5, price_idr, reward_points_offer, ai_checklist,
    ai_meta, status, expires_at, payment_method
  ) values (
    v_id, p_requester_id, left(v_title, 120), left(v_description, 500), v_mode,
    v_category, nullif(p_payload->>'area_label', ''), v_public,
    case when v_public is null then null else st_geohash(v_public::geometry, 5) end,
    coalesce(v_price, 0), least(greatest(v_points, 0), 50), v_checklist,
    coalesce(p_payload->'ai_meta', '{}'::jsonb), 'pending_review', v_expires, v_payment
  );

  if v_mode = 'offline' then
    insert into public.job_locations_private (job_id, geom, address_text)
    values (v_id, v_private, nullif(p_payload->>'address_text', ''));
  end if;

  insert into public.ai_audit_log (
    user_id, job_id, stage, input_hash, model, prompt_version, policy_version,
    decision, injection_suspected, latency_ms
  ) values (
    p_requester_id, v_id, 'analyze',
    coalesce(p_audit->>'input_hash', ''),
    coalesce(p_audit->>'model', 'fallback'),
    coalesce(p_audit->>'prompt_version', 'v3.0'),
    coalesce(p_audit->>'policy_version', '2026-12-a'),
    coalesce(nullif(p_audit->>'decision', ''), 'ok'),
    coalesce((p_audit->>'injection_suspected')::boolean, false),
    nullif(p_audit->>'latency_ms', '')::integer
  );

  return v_id;
end;
$$;

create or replace function public.internal_publish_job(
  p_job_id uuid,
  p_final jsonb,
  p_safety jsonb,
  p_audit jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_safe boolean := coalesce((p_safety->>'is_safe')::boolean, false);
  v_manual boolean := coalesce((p_safety->>'needs_manual_review')::boolean, false);
  v_injection boolean := coalesce((p_safety->>'injection_suspected')::boolean, false);
  v_decision text;
  v_status text;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status not in ('pending_review','needs_review') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if not v_safe then
    v_decision := 'rejected';
    v_status := 'rejected';
  elsif v_manual or v_injection then
    v_decision := 'needs_review';
    v_status := 'needs_review';
  else
    v_decision := 'ok';
    v_status := 'open';
  end if;

  update public.micro_jobs
  set
    title = left(coalesce(nullif(p_final->>'title', ''), title), 120),
    raw_description = left(coalesce(nullif(p_final->>'description', ''), raw_description), 500),
    job_mode = coalesce(nullif(p_final->>'job_mode', ''), job_mode),
    category = coalesce(nullif(p_final->>'category', ''), category),
    price_idr = coalesce(nullif(p_final->>'price_idr', '')::bigint, price_idr),
    reward_points_offer = coalesce(nullif(p_final->>'reward_points', '')::integer, reward_points_offer),
    ai_checklist = coalesce(p_final->'checklist', ai_checklist),
    status = v_status
  where id = p_job_id;

  insert into public.ai_audit_log (
    user_id, job_id, stage, input_hash, model, prompt_version, policy_version,
    decision, injection_suspected, latency_ms
  ) values (
    v_job.requester_id, p_job_id, 'publish_recheck',
    coalesce(p_audit->>'input_hash', ''),
    coalesce(p_audit->>'model', 'fallback'),
    coalesce(p_audit->>'prompt_version', 'v3.0'),
    coalesce(p_audit->>'policy_version', '2026-12-a'),
    v_decision, v_injection,
    nullif(p_audit->>'latency_ms', '')::integer
  );

  return v_status;
end;
$$;

create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_fee bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.payment_method = 'cod' then
    if not public._cod_eligible(v_uid) then
      raise exception 'JJ403 COD_NOT_ELIGIBLE' using errcode = 'P0001';
    end if;
    if v_amount < public._setting_int('cod_min_idr', 10000)
       or v_amount > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
    v_fee := greatest(
      (v_amount * public._setting_int('cod_commission_pct', 10)) / 100,
      public._setting_int('cod_commission_min_idr', 0)
    );
    if coalesce((select cod_debt_idr from public.user_accounts where user_id = v_uid), 0) + v_fee
       > public._setting_int('cod_debt_limit_idr', 100000) then
      raise exception 'JJ402 COD_DEBT_LIMIT' using errcode = 'P0001';
    end if;

    update public.micro_jobs
    set status = 'in_progress', solver_id = v_uid, agreed_price_idr = v_amount,
        funded_at = now(), started_at = now()
    where id = p_job_id;

    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'method', 'cod')
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'method', 'cod')
    );

    return query select p_job_id, 'in_progress'::text, v_amount;
    return;
  end if;

  update public.micro_jobs
  set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
  where id = p_job_id;

  perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
  );
  perform public._notify(
    v_uid,
    'job_funded',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
  );

  return query select p_job_id, 'funded'::text, v_amount;
end;
$$;

create or replace function public.confirm_job(p_job_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.requester_id <> v_uid then
    raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
  end if;
  if v_job.status = 'completed' then
    return 'completed';
  end if;
  if v_job.status <> 'submitted' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if v_job.payment_method = 'cod' then
    perform public._complete_cod(p_job_id);
  else
    perform public._release_escrow(p_job_id, 'confirm:' || p_job_id::text);
  end if;
  return 'completed';
end;
$$;

create or replace function public.redeem_points(
  p_points integer,
  p_idem_key text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_min integer := public._setting_int('min_redeem_points', 500)::integer;
  v_value_per_point bigint := public._setting_int('point_value_idr', 10);
  v_value bigint;
  v_credit bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_points int;
  v_key text := coalesce(nullif(p_idem_key, ''), 'redeem:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_points is null or p_points < v_min or p_points % 100 <> 0 then
    raise exception 'JJ400 INVALID_POINTS' using errcode = 'P0001';
  end if;

  v_value := p_points * v_value_per_point;
  v_credit := public._settle_cod_debt(v_uid, v_value);

  update public.user_accounts
  set reward_points = reward_points - p_points,
      wallet_balance_idr = wallet_balance_idr + v_credit
  where user_id = v_uid and reward_points >= p_points
  returning wallet_balance_idr, escrow_balance_idr, reward_points
  into v_wallet, v_escrow, v_points;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_POINTS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'point_redeem', v_value, 0, -p_points,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'points_redeemed',
    jsonb_build_object('points', p_points, 'value_idr', v_value, 'credited_idr', v_credit)
  );

  return v_credit;
end;
$$;

create or replace function public.request_withdrawal(
  p_amount_idr bigint,
  p_idem_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_wallet bigint;
  v_escrow bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'withdraw:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_withdraw', false) then
    raise exception 'JJ503 WITHDRAWALS_PAUSED' using errcode = 'P0001';
  end if;
  if p_amount_idr is null or p_amount_idr <= 0 then
    raise exception 'JJ400 INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  perform public._settle_cod_debt_from_wallet(v_uid);

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - p_amount_idr
  where user_id = v_uid and wallet_balance_idr >= p_amount_idr
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'withdrawal', -p_amount_idr, 0,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'withdrawal_requested',
    jsonb_build_object('amount_idr', p_amount_idr)
  );

  return 'requested';
end;
$$;

create or replace function public._release_escrow(
  p_job_id uuid,
  p_idem_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_fee bigint;
  v_payout bigint;
  v_credit bigint;
  v_fee_pct bigint;
  v_system uuid := public._system_user_id();
  v_req_wallet bigint;
  v_req_escrow bigint;
  v_solver_wallet bigint;
  v_solver_escrow bigint;
  v_system_wallet bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status = 'completed' then
    return;
  end if;
  if v_job.status not in ('submitted','disputed') then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);
  v_fee_pct := public._setting_int('platform_fee_pct', 0);
  v_fee := (v_amount * v_fee_pct) / 100;
  v_payout := v_amount - v_fee;

  update public.user_accounts
  set escrow_balance_idr = escrow_balance_idr - v_amount
  where user_id = v_job.requester_id
    and escrow_balance_idr >= v_amount
  returning wallet_balance_idr, escrow_balance_idr into v_req_wallet, v_req_escrow;

  if not found then
    raise exception 'JJ409 ESCROW_MISMATCH' using errcode = 'P0001';
  end if;

  v_credit := public._settle_cod_debt(v_job.solver_id, v_payout);

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr + v_credit,
      reward_points = reward_points + v_job.reward_points_offer
  where user_id = v_job.solver_id
  returning wallet_balance_idr, escrow_balance_idr into v_solver_wallet, v_solver_escrow;

  if not found then
    raise exception 'JJ409 SOLVER_MISSING' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.requester_id, p_job_id, 'job_payout', 0, -v_amount,
    v_req_wallet, v_req_escrow, p_idem_key || ':req'
  ) on conflict (idempotency_key) do nothing;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.solver_id, p_job_id, 'job_payout', v_payout, 0, v_job.reward_points_offer,
    v_solver_wallet, v_solver_escrow, p_idem_key || ':solver'
  ) on conflict (idempotency_key) do nothing;

  if v_fee > 0 then
    if v_system is null then
      raise exception 'JJ500 SYSTEM_ACCOUNT_MISSING' using errcode = 'P0001';
    end if;
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_fee
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, p_job_id, 'platform_fee', v_fee, 0,
      v_system_wallet, 0, p_idem_key || ':fee'
    ) on conflict (idempotency_key) do nothing;
  end if;

  update public.micro_jobs
  set status = 'completed', completed_at = now()
  where id = p_job_id;

  update public.user_profiles
  set completed_jobs = completed_jobs + 1,
      level = case
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 1000
          and coalesce(avg_rating, 0) >= 4.5 then 'gold'
        when coalesce((select reward_points from public.user_accounts where user_id = v_job.solver_id), 0) >= 300
          and completed_jobs + 1 >= 5 then 'silver'
        else level
      end
  where id = v_job.solver_id;

  perform public._notify(
    v_job.solver_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'payout_idr', v_credit)
  );
  perform public._notify(
    v_job.requester_id,
    'job_completed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );
end;
$$;

-- ============================================================================
-- 20261211000200_midtrans_payments.sql
-- ============================================================================
-- Midtrans Snap escrow: pay-at-claim payment intents.

alter table public.micro_jobs
  drop constraint if exists micro_jobs_status_check;
alter table public.micro_jobs
  add constraint micro_jobs_status_check check (status in (
    'pending_review','needs_review','rejected','open','negotiating',
    'awaiting_payment','funded','in_progress','submitted','completed',
    'cancelled','expired','disputed'
  ));
alter table public.micro_jobs
  add column if not exists payment_expires_at timestamptz;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  requester_id uuid not null references public.user_profiles(id),
  solver_id uuid references public.user_profiles(id),
  provider text not null default 'midtrans' check (provider in ('midtrans')),
  provider_ref text,
  order_id text not null unique,
  amount_idr bigint not null check (amount_idr > 0),
  status text not null default 'pending'
    check (status in ('pending','paid','expired','failed','cancelled')),
  method text,
  snap_token text,
  snap_url text,
  expires_at timestamptz not null,
  paid_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_payments_job on public.payments (job_id, created_at desc);

alter table public.payments enable row level security;

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments
  for select to authenticated
  using (
    requester_id = (select auth.uid())
    or solver_id = (select auth.uid())
  );

grant select on public.payments to authenticated;
grant all on public.payments to service_role;

create or replace function public.internal_mark_payment_paid(
  p_order_id text,
  p_provider_ref text,
  p_raw jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
  v_job public.micro_jobs%rowtype;
  v_wallet bigint;
  v_escrow bigint;
begin
  select * into v_pay from public.payments where order_id = p_order_id for update;
  if not found then
    raise exception 'JJ404 PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_pay.status = 'paid' then
    return 'paid';
  end if;
  if v_pay.status <> 'pending' then
    return v_pay.status;
  end if;

  select * into v_job from public.micro_jobs where id = v_pay.job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.user_accounts
  set escrow_balance_idr = escrow_balance_idr + v_pay.amount_idr
  where user_id = v_job.requester_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if not found then
    raise exception 'JJ409 ACCOUNT_MISSING' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.requester_id, v_job.id, 'escrow_lock', 0, v_pay.amount_idr,
    v_wallet, v_escrow, 'pay:' || p_order_id
  ) on conflict (idempotency_key) do nothing;

  update public.payments
  set status = 'paid',
      provider_ref = p_provider_ref,
      paid_at = now(),
      raw = p_raw,
      updated_at = now()
  where order_id = p_order_id;

  update public.micro_jobs
  set status = 'funded',
      funded_at = now(),
      payment_expires_at = null
  where id = v_job.id;

  perform public._notify(
    v_pay.solver_id,
    'job_funded',
    jsonb_build_object('job_id', v_job.id, 'title', v_job.title, 'escrow_idr', v_pay.amount_idr)
  );
  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', v_job.id, 'title', v_job.title, 'solver_id', v_pay.solver_id)
  );

  return 'paid';
end;
$$;

create or replace function public.internal_mark_payment_failed(
  p_order_id text,
  p_status text,
  p_raw jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
  v_job public.micro_jobs%rowtype;
  v_status text := case when p_status = 'expire' then 'expired' else 'failed' end;
begin
  select * into v_pay from public.payments where order_id = p_order_id for update;
  if not found then
    raise exception 'JJ404 PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_pay.status = 'paid' then
    return 'paid';
  end if;
  if v_pay.status <> 'pending' then
    return v_pay.status;
  end if;

  select * into v_job from public.micro_jobs where id = v_pay.job_id for update;
  if not found then
    return v_status;
  end if;

  update public.payments
  set status = v_status, raw = p_raw, updated_at = now()
  where order_id = p_order_id;

  if v_job.status = 'awaiting_payment' then
    update public.micro_jobs
    set status = 'open',
        solver_id = null,
        agreed_price_idr = null,
        funded_at = null,
        started_at = null,
        payment_expires_at = null
    where id = v_job.id;

    perform public._notify(
      v_pay.solver_id,
      'job_cancelled',
      jsonb_build_object('job_id', v_job.id, 'title', v_job.title, 'status', v_status)
    );
  end if;

  return v_status;
end;
$$;

create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_fee bigint;
  v_balance bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('awaiting_payment','funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('awaiting_payment','funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.payment_method = 'cod' then
    if not public._cod_eligible(v_uid) then
      raise exception 'JJ403 COD_NOT_ELIGIBLE' using errcode = 'P0001';
    end if;
    if v_amount < public._setting_int('cod_min_idr', 10000)
       or v_amount > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
    v_fee := greatest(
      (v_amount * public._setting_int('cod_commission_pct', 10)) / 100,
      public._setting_int('cod_commission_min_idr', 0)
    );
    if coalesce((select cod_debt_idr from public.user_accounts where user_id = v_uid), 0) + v_fee
       > public._setting_int('cod_debt_limit_idr', 100000) then
      raise exception 'JJ402 COD_DEBT_LIMIT' using errcode = 'P0001';
    end if;

    update public.micro_jobs
    set status = 'in_progress', solver_id = v_uid, agreed_price_idr = v_amount,
        funded_at = now(), started_at = now()
    where id = p_job_id;

    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'method', 'cod')
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'method', 'cod')
    );

    return query select p_job_id, 'in_progress'::text, v_amount;
    return;
  end if;

  select wallet_balance_idr into v_balance
  from public.user_accounts where user_id = v_job.requester_id;

  if v_balance is not null and v_balance >= v_amount then
    update public.micro_jobs
    set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
    where id = p_job_id;
    perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);
    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
    );
    return query select p_job_id, 'funded'::text, v_amount;
    return;
  end if;

  update public.micro_jobs
  set status = 'awaiting_payment',
      solver_id = v_uid,
      agreed_price_idr = v_amount,
      payment_expires_at = now() + interval '15 minutes'
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'awaiting_payment', true)
  );

  return query select p_job_id, 'awaiting_payment'::text, v_amount;
end;
$$;

create or replace function public.cancel_job(
  p_job_id uuid,
  p_reason text default null,
  p_idem_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_comp bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'cancel:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
  v_status text;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_uid <> v_job.requester_id
     and (v_job.solver_id is null or v_uid <> v_job.solver_id) then
    raise exception 'JJ403 NOT_JOB_PARTY' using errcode = 'P0001';
  end if;
  if v_job.status in ('cancelled','expired','completed') then
    return v_job.status;
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.status in ('open','negotiating','awaiting_payment') then
    if v_uid <> v_job.requester_id and v_job.status <> 'awaiting_payment' then
      raise exception 'JJ403 NOT_JOB_OWNER' using errcode = 'P0001';
    end if;
    if v_job.status = 'awaiting_payment' then
      update public.payments
      set status = 'cancelled', updated_at = now()
      where job_id = p_job_id and status = 'pending';
    end if;
    v_status := 'cancelled';
  elsif v_job.status = 'funded' then
    if v_uid = v_job.requester_id then
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'cancelled';
    else
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'open';
    end if;
  elsif v_job.status = 'in_progress' then
    if v_job.payment_method = 'cod' then
      v_status := case when v_uid = v_job.requester_id then 'cancelled' else 'open' end;
      update public.user_accounts
      set cancelled_jobs = cancelled_jobs + 1
      where user_id = v_uid;
    elsif v_uid = v_job.requester_id then
      v_comp := least((v_amount * 20) / 100, 15000);
      perform public._refund_escrow(p_job_id, v_key, v_comp);
      v_status := 'cancelled';
      update public.user_accounts
      set cancelled_jobs = cancelled_jobs + 1
      where user_id = v_uid;
    else
      perform public._refund_escrow(p_job_id, v_key, 0);
      v_status := 'open';
      update public.user_accounts
      set cancelled_jobs = cancelled_jobs + 1
      where user_id = v_uid;
    end if;
  else
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = v_status,
      cancelled_at = case when v_status = 'cancelled' then now() else null end,
      cancel_reason = case when v_status = 'cancelled' then left(coalesce(p_reason, 'Dibatalkan'), 280) else cancel_reason end,
      solver_id = case when v_status = 'open' then null else solver_id end,
      agreed_price_idr = case when v_status = 'open' then null else agreed_price_idr end,
      funded_at = case when v_status = 'open' then null else funded_at end,
      started_at = case when v_status = 'open' then null else started_at end,
      payment_expires_at = null
  where id = p_job_id;

  perform public._notify(
    case when v_uid = v_job.requester_id then v_job.solver_id else v_job.requester_id end,
    'job_cancelled',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'status', v_status)
  );

  return v_status;
end;
$$;

-- ============================================================================
-- 20261211000300_negotiating_visibility.sql
-- ============================================================================
-- A job switches to 'negotiating' the moment a solver sends an offer, which
-- drops it from the 'open' feed. Let the bidder keep reading the job (and its
-- public coordinates) so it stays visible to them.

create or replace function public.is_job_bidder(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.job_offers o
    where o.job_id = p_job_id
      and o.solver_id = (select auth.uid())
  );
$$;

revoke all on function public.is_job_bidder(uuid) from public, anon;
grant execute on function public.is_job_bidder(uuid) to authenticated;

drop policy if exists jobs_read on public.micro_jobs;
create policy jobs_read on public.micro_jobs
  for select to authenticated
  using (
    status = 'open'
    or requester_id = (select auth.uid())
    or solver_id = (select auth.uid())
    or public.is_job_bidder(id)
    or public.is_admin()
  );

-- Include jobs the caller has bid on, even after they leave 'open', so the feed
-- still carries their coordinates.
create or replace function public.nearby_jobs(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 2000,
  p_category text default null,
  p_cursor_distance_m double precision default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  title text,
  category text,
  job_mode text,
  area_label text,
  price_idr bigint,
  reward_points_offer integer,
  ai_checklist jsonb,
  lat double precision,
  lng double precision,
  distance_m double precision,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_point geography;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if (select auth.uid()) is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'JJ400 INVALID_LOCATION' using errcode = 'P0001';
  end if;
  if p_radius_m is null or p_radius_m < 100 or p_radius_m > 5000 then
    raise exception 'JJ400 INVALID_RADIUS' using errcode = 'P0001';
  end if;

  v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;

  return query
  select
    j.id,
    j.title,
    j.category,
    j.job_mode,
    j.area_label,
    j.price_idr,
    j.reward_points_offer,
    j.ai_checklist,
    st_y(j.geom_public::geometry),
    st_x(j.geom_public::geometry),
    st_distance(j.geom_public, v_point),
    j.created_at
  from public.micro_jobs j
  where (j.status = 'open' or public.is_job_bidder(j.id))
    and j.job_mode = 'offline'
    and j.geom_public is not null
    and (p_category is null or j.category = p_category)
    and st_dwithin(j.geom_public, v_point, p_radius_m)
    and (
      p_cursor_distance_m is null
      or p_cursor_created_at is null
      or p_cursor_id is null
      or st_distance(j.geom_public, v_point) > p_cursor_distance_m
      or (
        st_distance(j.geom_public, v_point) = p_cursor_distance_m
        and (
          j.created_at < p_cursor_created_at
          or (j.created_at = p_cursor_created_at and j.id < p_cursor_id)
        )
      )
    )
  order by 11 asc, j.created_at desc, j.id desc
  limit v_limit;
end;
$$;

-- ============================================================================
-- 20261211000400_chat_negotiation.sql
-- ============================================================================
-- Let a bidder (and the requester) chat during negotiation, before the job is
-- funded. Previously messages were only allowed once the job was funded, so a
-- solver who had just sent an offer hit a row-level security error.

drop policy if exists messages_read on public.job_messages;
create policy messages_read on public.job_messages
  for select to authenticated
  using (public.is_job_party(job_id) or public.is_job_bidder(job_id));

drop policy if exists messages_insert_party on public.job_messages;
create policy messages_insert_party on public.job_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or j.solver_id = (select auth.uid())
          or public.is_job_bidder(j.id)
        )
        and j.status in ('open','negotiating','funded','in_progress','submitted','disputed')
    )
  );

-- ============================================================================
-- 20261211000500_realtime_publication.sql
-- ============================================================================
-- Publish the tables the client subscribes to for live chat, notifications and
-- job/offer status. Guarded so it also applies to plain Postgres (pglite).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.notifications';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.job_messages';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.job_offers';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.micro_jobs';
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- ============================================================================
-- 20261211000600_proof_upload.sql
-- ============================================================================
-- A solver may attach proof photos as soon as the job is claimed (funded), not
-- only after check-in. Broadens the insert policies for job_proofs and storage.

drop policy if exists proofs_insert_solver on public.job_proofs;
create policy proofs_insert_solver on public.job_proofs
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and j.solver_id = (select auth.uid())
        and j.status in ('funded','in_progress','submitted')
    )
  );

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute 'drop policy if exists jj_proofs_insert on storage.objects';
    execute $p$
      create policy jj_proofs_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'proofs'
        and exists (
          select 1 from public.micro_jobs j
          where j.id = (storage.foldername(name))[1]::uuid
            and j.solver_id = (select auth.uid())
            and j.status in ('funded','in_progress','submitted')
        )
      )
    $p$;
  end if;
end;
$$;

-- ============================================================================
-- 20261211000700_credit_limit.sql
-- ============================================================================
-- Per-account credit line: users can fund/claim jobs without topping up first.
-- The shortfall becomes debt (credit_debt_idr), settled automatically from later
-- balance, payouts, or redeemed points. COD commission debt (cod_debt_idr)
-- shares the same limit.

alter table public.user_accounts
  add column if not exists credit_limit_idr bigint
    check (credit_limit_idr is null or credit_limit_idr >= 0),
  add column if not exists credit_debt_idr bigint not null default 0
    check (credit_debt_idr >= 0);

insert into public.app_settings (key, value) values
  ('credit_enabled', 'true'::jsonb),
  ('credit_limit_default_idr', '100000'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_tx_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_tx_type_check check (tx_type in (
    'topup','escrow_lock','escrow_refund','job_payout','platform_fee',
    'cancel_compensation','point_redeem','withdrawal','dispute_adjustment',
    'cod_commission','cod_debt_settle','credit_borrow','credit_settle'
  ));

create or replace function public._credit_limit(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public._setting_bool('credit_enabled', true) then 0
    else coalesce(
      (select credit_limit_idr from public.user_accounts where user_id = p_user_id),
      public._setting_int('credit_limit_default_idr', 0)
    )
  end;
$$;

create or replace function public._credit_remaining(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    0,
    public._credit_limit(p_user_id)
      - coalesce((select cod_debt_idr from public.user_accounts where user_id = p_user_id), 0)
      - coalesce((select credit_debt_idr from public.user_accounts where user_id = p_user_id), 0)
  );
$$;

revoke all on function public._credit_limit(uuid) from public, anon, authenticated;
revoke all on function public._credit_remaining(uuid) from public, anon, authenticated;

create or replace function public.my_credit()
returns table (
  credit_limit_idr bigint,
  credit_remaining_idr bigint,
  credit_debt_idr bigint,
  cod_debt_idr bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    public._credit_limit((select auth.uid())),
    public._credit_remaining((select auth.uid())),
    coalesce((select credit_debt_idr from public.user_accounts where user_id = (select auth.uid())), 0),
    coalesce((select cod_debt_idr from public.user_accounts where user_id = (select auth.uid())), 0);
$$;

revoke all on function public.my_credit() from public, anon;
grant execute on function public.my_credit() to authenticated;

-- Eligibility now depends on remaining credit, not account age.
create or replace function public._cod_eligible(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    not exists (select 1 from public.user_accounts where user_id = p_user_id and is_system)
    and exists (
      select 1
      from auth.users u
      where u.id = p_user_id
        and u.email_confirmed_at is not null
    )
    and coalesce((select completed_jobs from public.user_profiles where id = p_user_id), 0)
      >= public._setting_int('cod_min_completed_jobs', 0)
    and not exists (
      select 1 from public.user_accounts
      where user_id = p_user_id and suspended_until is not null and suspended_until > now()
    )
    and public._credit_remaining(p_user_id) > 0;
$$;

-- Fund escrow from wallet first, then from the remaining credit line.
create or replace function public._lock_escrow(
  p_job_id uuid,
  p_solver_id uuid,
  p_requester_id uuid,
  p_amount_idr bigint,
  p_idem_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet bigint;
  v_escrow bigint;
  v_remaining bigint;
  v_pay_wallet bigint;
  v_pay_credit bigint;
begin
  if exists (select 1 from public.wallet_transactions where idempotency_key = p_idem_key) then
    return;
  end if;

  select wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow
  from public.user_accounts where user_id = p_requester_id for update;

  v_remaining := public._credit_remaining(p_requester_id);
  if v_wallet is null or v_wallet + v_remaining < p_amount_idr then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  v_pay_wallet := least(v_wallet, p_amount_idr);
  v_pay_credit := p_amount_idr - v_pay_wallet;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - v_pay_wallet,
      escrow_balance_idr = escrow_balance_idr + p_amount_idr,
      credit_debt_idr = credit_debt_idr + v_pay_credit
  where user_id = p_requester_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_requester_id, p_job_id, 'escrow_lock', -v_pay_wallet, p_amount_idr,
    v_wallet, v_escrow, p_idem_key
  );

  if v_pay_credit > 0 then
    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      p_requester_id, p_job_id, 'credit_borrow', v_pay_credit, 0,
      v_wallet, v_escrow, p_idem_key || ':credit'
    ) on conflict (idempotency_key) do nothing;
  end if;
end;
$$;

-- Refund repays any credit debt first; the rest returns to the wallet.
create or replace function public._refund_escrow(
  p_job_id uuid,
  p_idem_key text,
  p_compensation_idr bigint default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_refund bigint;
  v_comp bigint := greatest(coalesce(p_compensation_idr, 0), 0);
  v_debt bigint;
  v_repay bigint;
  v_to_wallet bigint;
  v_req_wallet bigint;
  v_req_escrow bigint;
  v_solver_wallet bigint;
  v_solver_escrow bigint;
begin
  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status not in ('funded','in_progress','submitted','disputed') then
    return;
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);
  v_comp := least(v_comp, v_amount);
  v_refund := v_amount - v_comp;

  select credit_debt_idr into v_debt
  from public.user_accounts where user_id = v_job.requester_id for update;
  v_repay := least(coalesce(v_debt, 0), v_refund);
  v_to_wallet := v_refund - v_repay;

  update public.user_accounts
  set escrow_balance_idr = escrow_balance_idr - v_amount,
      credit_debt_idr = credit_debt_idr - v_repay,
      wallet_balance_idr = wallet_balance_idr + v_to_wallet
  where user_id = v_job.requester_id
    and escrow_balance_idr >= v_amount
  returning wallet_balance_idr, escrow_balance_idr into v_req_wallet, v_req_escrow;

  if not found then
    raise exception 'JJ409 ESCROW_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_job.requester_id, p_job_id, 'escrow_refund', v_to_wallet, -v_amount,
    v_req_wallet, v_req_escrow, p_idem_key || ':refund'
  ) on conflict (idempotency_key) do nothing;

  if v_repay > 0 then
    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_job.requester_id, p_job_id, 'credit_settle', 0, 0,
      v_req_wallet, v_req_escrow, p_idem_key || ':repay'
    ) on conflict (idempotency_key) do nothing;
  end if;

  if v_comp > 0 and v_job.solver_id is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_comp
    where user_id = v_job.solver_id
    returning wallet_balance_idr, escrow_balance_idr into v_solver_wallet, v_solver_escrow;

    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_job.solver_id, p_job_id, 'cancel_compensation', v_comp, 0,
      v_solver_wallet, v_solver_escrow, p_idem_key || ':comp'
    ) on conflict (idempotency_key) do nothing;
  end if;
end;
$$;

-- Debt settlement now clears COD debt, then credit debt.
create or replace function public._settle_cod_debt(p_user_id uuid, p_amount bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cod bigint;
  v_credit bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_remaining bigint;
  v_pay bigint;
  v_system uuid := public._system_user_id();
  v_system_wallet bigint;
begin
  if p_amount is null or p_amount <= 0 then
    return coalesce(p_amount, 0);
  end if;

  select cod_debt_idr, credit_debt_idr, wallet_balance_idr, escrow_balance_idr
  into v_cod, v_credit, v_wallet, v_escrow
  from public.user_accounts where user_id = p_user_id for update;
  if v_wallet is null then
    return p_amount;
  end if;

  v_remaining := p_amount;

  if coalesce(v_cod, 0) > 0 then
    v_pay := least(v_cod, v_remaining);
    update public.user_accounts
    set cod_debt_idr = cod_debt_idr - v_pay
    where user_id = p_user_id;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      p_user_id, 'cod_debt_settle', -v_pay, 0,
      v_wallet, v_escrow, 'cod-debt:' || gen_random_uuid()
    );
    v_remaining := v_remaining - v_pay;
  end if;

  if v_remaining > 0 and coalesce(v_credit, 0) > 0 then
    v_pay := least(v_credit, v_remaining);
    update public.user_accounts
    set credit_debt_idr = credit_debt_idr - v_pay
    where user_id = p_user_id;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      p_user_id, 'credit_settle', -v_pay, 0,
      v_wallet, v_escrow, 'credit-debt:' || gen_random_uuid()
    );
    v_remaining := v_remaining - v_pay;
  end if;

  v_pay := p_amount - v_remaining;
  if v_pay > 0 and v_system is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_pay
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, 'credit_settle', v_pay, 0,
      v_system_wallet, 0, 'debt-sys:' || gen_random_uuid()
    );
  end if;

  return v_remaining;
end;
$$;

-- Clearing debt from an existing wallet balance (e.g. before withdrawal).
create or replace function public._settle_cod_debt_from_wallet(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_pay bigint;
  v_system uuid := public._system_user_id();
  v_system_wallet bigint;
begin
  select cod_debt_idr + credit_debt_idr, wallet_balance_idr, escrow_balance_idr
  into v_debt, v_wallet, v_escrow
  from public.user_accounts where user_id = p_user_id for update;
  if v_debt is null or v_debt = 0 or v_wallet <= 0 then
    return;
  end if;
  v_pay := least(v_debt, v_wallet);
  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - v_pay,
      credit_debt_idr = greatest(0, credit_debt_idr - v_pay),
      cod_debt_idr = greatest(0, cod_debt_idr - greatest(0, v_pay - credit_debt_idr))
  where user_id = p_user_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;
  if v_system is not null then
    update public.user_accounts
    set wallet_balance_idr = wallet_balance_idr + v_pay
    where user_id = v_system
    returning wallet_balance_idr into v_system_wallet;
    insert into public.wallet_transactions (
      user_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      v_system, 'credit_settle', v_pay, 0,
      v_system_wallet, 0, 'debt-wd-sys:' || gen_random_uuid()
    );
  end if;
  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_user_id, 'credit_settle', -v_pay, 0,
    v_wallet, v_escrow, 'debt-wd:' || gen_random_uuid()
  );
end;
$$;

-- COD debt pre-check now uses the shared remaining limit.
create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_fee bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.payment_method = 'cod' then
    if not public._cod_eligible(v_uid) then
      raise exception 'JJ403 COD_NOT_ELIGIBLE' using errcode = 'P0001';
    end if;
    if v_amount < public._setting_int('cod_min_idr', 10000)
       or v_amount > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
    v_fee := greatest(
      (v_amount * public._setting_int('cod_commission_pct', 10)) / 100,
      public._setting_int('cod_commission_min_idr', 0)
    );
    if v_fee > public._credit_remaining(v_uid) then
      raise exception 'JJ402 COD_DEBT_LIMIT' using errcode = 'P0001';
    end if;

    update public.micro_jobs
    set status = 'in_progress', solver_id = v_uid, agreed_price_idr = v_amount,
        funded_at = now(), started_at = now()
    where id = p_job_id;

    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'method', 'cod')
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'method', 'cod')
    );

    return query select p_job_id, 'in_progress'::text, v_amount;
    return;
  end if;

  update public.micro_jobs
  set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
  where id = p_job_id;

  perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
  );
  perform public._notify(
    v_uid,
    'job_funded',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
  );

  return query select p_job_id, 'funded'::text, v_amount;
end;
$$;

-- ============================================================================
-- 20261211000800_chat_any_status.sql
-- ============================================================================
-- Allow a party or bidder to send chat messages regardless of job status.
-- Rejected/normal offers return the job to 'open', where chatting was blocked.
-- Read access (messages_read) already grants the same people, so keep them in sync.

drop policy if exists messages_insert_party on public.job_messages;
create policy messages_insert_party on public.job_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or j.solver_id = (select auth.uid())
          or public.is_job_bidder(j.id)
        )
    )
  );

-- ============================================================================
-- 20261211000900_proof_file_name.sql
-- ============================================================================
-- Keep the original file name so the UI shows a friendly label instead of the
-- long storage path.
alter table public.job_proofs
  add column if not exists file_name text
    check (file_name is null or char_length(file_name) <= 200);

-- ============================================================================
-- 20261211001000_security_hardening.sql
-- ============================================================================
-- Security hardening: functions added in the COD/Midtrans migrations kept the
-- default PUBLIC EXECUTE grant, so any (even anonymous) caller could invoke
-- money-moving SECURITY DEFINER functions. Lock them down and tighten a few
-- policies. Everything is guarded so this file is safe to re-run and does not
-- depend on optional migrations being present.

-- Internal helpers: no client role may execute them directly.
do $$
declare
  sig text;
begin
  foreach sig in array array[
    'public._cod_eligible(uuid)',
    'public._settle_cod_debt(uuid,bigint)',
    'public._settle_cod_debt_from_wallet(uuid)',
    'public._complete_cod(uuid)',
    'public._lock_escrow(uuid,uuid,uuid,bigint,text)',
    'public._release_escrow(uuid,text)',
    'public._refund_escrow(uuid,text,bigint)',
    'public._credit_limit(uuid)',
    'public._credit_remaining(uuid)'
  ] loop
    if to_regprocedure(sig) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', sig);
    end if;
  end loop;
end;
$$;

-- Payment state transitions may only be triggered by the server (service role).
do $$
begin
  if to_regprocedure('public.internal_mark_payment_paid(text,text,jsonb)') is not null then
    execute 'revoke all on function public.internal_mark_payment_paid(text, text, jsonb) from public, anon, authenticated';
    execute 'grant execute on function public.internal_mark_payment_paid(text, text, jsonb) to service_role';
  end if;
  if to_regprocedure('public.internal_mark_payment_failed(text,text,jsonb)') is not null then
    execute 'revoke all on function public.internal_mark_payment_failed(text, text, jsonb) from public, anon, authenticated';
    execute 'grant execute on function public.internal_mark_payment_failed(text, text, jsonb) to service_role';
  end if;
end;
$$;

-- payments: read-only for the parties, writes only via service role.
do $$
begin
  if to_regclass('public.payments') is not null then
    execute 'revoke all on table public.payments from anon';
    execute 'revoke insert, update, delete on table public.payments from authenticated';
    execute 'grant select on table public.payments to authenticated';
  end if;
end;
$$;

-- A bidder only keeps access while their offer is still pending. Once accepted
-- they are the solver (job party); once rejected/withdrawn they lose access.
do $$
begin
  if to_regprocedure('public.is_job_bidder(uuid)') is not null then
    execute $fn$
      create or replace function public.is_job_bidder(p_job_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $body$
        select exists (
          select 1
          from public.job_offers o
          where o.job_id = p_job_id
            and o.solver_id = (select auth.uid())
            and o.status = 'pending'
        );
      $body$;
    $fn$;
    execute 'revoke all on function public.is_job_bidder(uuid) from public, anon';
    execute 'grant execute on function public.is_job_bidder(uuid) to authenticated';
  end if;
end;
$$;

-- Operational settings (limits, kill switches) are not public.
do $$
begin
  if to_regclass('public.app_settings') is not null then
    execute 'drop policy if exists app_settings_read on public.app_settings';
    execute 'create policy app_settings_read on public.app_settings for select to authenticated using (public.is_admin())';
  end if;
end;
$$;

-- Lock down the public avatars bucket: images only, max 5 MB.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
    set public = true,
        file_size_limit = 5242880,
        allowed_mime_types = array['image/jpeg','image/png','image/webp']
    where id = 'avatars';
  end if;
end;
$$;

-- ============================================================================
-- 20261211001100_two_location.sql
-- ============================================================================
-- Fase 3: two-location jobs (pickup + destination) with per-stop proofs.

alter table public.micro_jobs
  add column if not exists is_route boolean not null default false,
  add column if not exists route_distance_m integer
    check (route_distance_m is null or route_distance_m >= 0);

insert into public.app_settings (key, value) values
  ('route_per_km_idr', '2000'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

create table if not exists public.job_stops (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  seq integer not null check (seq >= 0 and seq <= 9),
  kind text not null check (kind in ('pickup','destination','waypoint')),
  label text not null check (char_length(label) between 2 and 120),
  area_label text,
  geom_public geography(point,4326),
  created_at timestamptz not null default now(),
  unique (job_id, seq)
);
create index if not exists idx_job_stops_job on public.job_stops (job_id, seq);

create table if not exists public.job_stop_locations_private (
  stop_id uuid primary key references public.job_stops(id) on delete cascade,
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  geom geography(point,4326) not null,
  address_text text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists idx_job_stop_private_job on public.job_stop_locations_private (job_id);

alter table public.job_proofs
  add column if not exists stop_id uuid references public.job_stops(id) on delete set null;

grant select on public.job_stops to authenticated;
grant select on public.job_stop_locations_private to authenticated;

alter table public.job_stops enable row level security;
alter table public.job_stop_locations_private enable row level security;

drop policy if exists job_stops_read on public.job_stops;
create policy job_stops_read on public.job_stops
  for select to authenticated
  using (
    exists (
      select 1
      from public.micro_jobs j
      where j.id = job_id
        and (
          j.status = 'open'
          or j.requester_id = (select auth.uid())
          or j.solver_id = (select auth.uid())
          or public.is_job_bidder(j.id)
          or public.is_admin()
        )
    )
  );

drop policy if exists job_stop_private_read on public.job_stop_locations_private;
create policy job_stop_private_read on public.job_stop_locations_private
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or (
            j.solver_id = (select auth.uid())
            and j.status in ('funded','in_progress','submitted','disputed','completed')
          )
        )
    )
  );

-- Server-only: persist stops + exact locations and derive route distance.
create or replace function public.internal_set_job_stops(
  p_job_id uuid,
  p_stops jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_stop jsonb;
  v_index integer := 0;
  v_count integer;
  v_stop_id uuid;
  v_lat double precision;
  v_lng double precision;
  v_kind text;
  v_prev geography;
  v_current geography;
  v_public geography;
  v_distance double precision := 0;
begin
  if p_job_id is null or not exists (select 1 from public.micro_jobs where id = p_job_id) then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_stops is null or jsonb_typeof(p_stops) <> 'array' then
    raise exception 'JJ422 STOPS_INVALID' using errcode = 'P0001';
  end if;
  v_count := jsonb_array_length(p_stops);
  if v_count < 2 or v_count > 10 then
    raise exception 'JJ422 STOPS_INVALID' using errcode = 'P0001';
  end if;

  delete from public.job_stops where job_id = p_job_id;

  for v_stop in select value from jsonb_array_elements(p_stops) loop
    v_lat := (v_stop->>'lat')::double precision;
    v_lng := (v_stop->>'lng')::double precision;
    if v_lat is null or v_lng is null
       or v_lat < -90 or v_lat > 90 or v_lng < -180 or v_lng > 180 then
      raise exception 'JJ422 STOP_COORDS_INVALID' using errcode = 'P0001';
    end if;
    if coalesce(char_length(btrim(v_stop->>'label')), 0) < 2 then
      raise exception 'JJ422 STOP_LABEL_INVALID' using errcode = 'P0001';
    end if;
    if coalesce(char_length(btrim(v_stop->>'address')), 0) < 8 then
      raise exception 'JJ422 STOP_ADDRESS_REQUIRED' using errcode = 'P0001';
    end if;

    v_kind := nullif(btrim(coalesce(v_stop->>'kind', '')), '');
    if v_kind is null then
      v_kind := case
        when v_index = 0 then 'pickup'
        when v_index = v_count - 1 then 'destination'
        else 'waypoint'
      end;
    end if;
    if v_kind not in ('pickup','destination','waypoint') then
      raise exception 'JJ422 STOP_KIND_INVALID' using errcode = 'P0001';
    end if;

    v_current := st_setsrid(st_makepoint(v_lng, v_lat), 4326)::geography;
    if v_prev is not null then
      v_distance := v_distance + st_distance(v_prev, v_current);
    end if;
    v_prev := v_current;

    -- Public stop marker is jittered so exact coordinates stay private until agreed.
    v_public := st_project(v_current, 200 + random() * 100, radians(random() * 360));

    insert into public.job_stops (job_id, seq, kind, label, area_label, geom_public)
    values (
      p_job_id,
      v_index,
      v_kind,
      btrim(v_stop->>'label'),
      nullif(btrim(coalesce(v_stop->>'area', '')), ''),
      v_public
    )
    returning id into v_stop_id;

    insert into public.job_stop_locations_private (stop_id, job_id, geom, address_text, notes)
    values (
      v_stop_id,
      p_job_id,
      v_current,
      btrim(v_stop->>'address'),
      nullif(btrim(coalesce(v_stop->>'notes', '')), '')
    );

    v_index := v_index + 1;
  end loop;

  update public.micro_jobs
  set is_route = true,
      route_distance_m = round(v_distance)::integer
  where id = p_job_id;
end;
$$;

revoke all on function public.internal_set_job_stops(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.internal_set_job_stops(uuid, jsonb) to service_role;

-- Client-read helper: public area coords always, exact coords/address when RLS allows.
create or replace function public.job_stops_for(p_job_ids uuid[])
returns table (
  id uuid,
  job_id uuid,
  seq integer,
  kind text,
  label text,
  area_label text,
  public_lat double precision,
  public_lng double precision,
  private_lat double precision,
  private_lng double precision,
  address_text text,
  notes text
)
language sql
stable
security invoker
set search_path = pg_catalog, public, extensions, pg_temp
as $$
  select
    s.id,
    s.job_id,
    s.seq,
    s.kind,
    s.label,
    s.area_label,
    st_y(s.geom_public::geometry),
    st_x(s.geom_public::geometry),
    st_y(l.geom::geometry),
    st_x(l.geom::geometry),
    l.address_text,
    l.notes
  from public.job_stops s
  left join public.job_stop_locations_private l on l.stop_id = s.id
  where s.job_id = any(p_job_ids)
  order by s.job_id, s.seq;
$$;

revoke all on function public.job_stops_for(uuid[]) from public, anon;
grant execute on function public.job_stops_for(uuid[]) to authenticated;

-- start_job: attach pickup check-in to the pickup stop when the job is a route.
create or replace function public.start_job(
  p_job_id uuid,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy_m numeric default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_private public.job_locations_private%rowtype;
  v_point geography;
  v_stop uuid;
  v_radius bigint := public._setting_int('checkin_radius_m', 150);
  v_max_accuracy bigint := public._setting_int('checkin_max_accuracy_m', 100);
  v_distance double precision;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'in_progress' or v_job.status = 'submitted' then
    return v_job.status;
  end if;
  if v_job.status <> 'funded' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if v_job.job_mode = 'offline' then
    if p_lat is null or p_lng is null or p_accuracy_m is null then
      raise exception 'JJ400 CHECKIN_REQUIRED' using errcode = 'P0001';
    end if;
    if p_accuracy_m > v_max_accuracy then
      raise exception 'JJ422 ACCURACY_TOO_LOW' using errcode = 'P0001';
    end if;

    select * into v_private from public.job_locations_private where job_id = p_job_id;
    if not found then
      raise exception 'JJ409 PRIVATE_LOCATION_MISSING' using errcode = 'P0001';
    end if;

    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    v_distance := st_distance(v_point, v_private.geom);
    if v_distance > v_radius then
      raise exception 'JJ422 OUT_OF_RANGE' using errcode = 'P0001';
    end if;

    if v_job.is_route then
      select s.id into v_stop
      from public.job_stops s
      where s.job_id = p_job_id and s.kind = 'pickup'
      order by s.seq
      limit 1;
    end if;

    insert into public.job_proofs (
      job_id, uploader_id, kind, checkin_geom, accuracy_m, stop_id
    ) values (
      p_job_id, v_uid, 'gps_checkin', v_point, p_accuracy_m, v_stop
    );
  end if;

  update public.micro_jobs
  set status = 'in_progress', started_at = now()
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_started',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'in_progress';
end;
$$;

-- submit_job: route jobs must include a destination proof.
create or replace function public.submit_job(
  p_job_id uuid,
  p_checklist jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'submitted' then
    return 'submitted';
  end if;
  if v_job.status <> 'in_progress' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_checklist is not null and exists (
    select 1
    from jsonb_array_elements(p_checklist) item
    where not coalesce((item->>'done')::boolean, false)
  ) then
    raise exception 'JJ422 CHECKLIST_INCOMPLETE' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.job_proofs
    where job_id = p_job_id and kind in ('photo','file')
  ) then
    raise exception 'JJ422 PROOF_REQUIRED' using errcode = 'P0001';
  end if;

  if v_job.is_route and not exists (
    select 1
    from public.job_proofs pr
    join public.job_stops s on s.id = pr.stop_id
    where pr.job_id = p_job_id
      and pr.kind in ('photo','file')
      and s.kind = 'destination'
  ) then
    raise exception 'JJ422 DESTINATION_PROOF_REQUIRED' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = 'submitted',
      submitted_at = now(),
      checklist_state = coalesce(p_checklist, checklist_state)
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_submitted',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'submitted';
end;
$$;

-- ============================================================================
-- 20261212000100_chat_photos.sql
-- ============================================================================
-- Fase 4: photos in job chat.
-- job_messages.image_path already exists; add a private chat bucket with
-- party-scoped access.

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('chat', 'chat', false, 8388608, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists jj_chat_read on storage.objects';
    execute $policy$
      create policy jj_chat_read on storage.objects
      for select to authenticated
      using (
        bucket_id = 'chat'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;

    execute 'drop policy if exists jj_chat_insert on storage.objects';
    execute $policy$
      create policy jj_chat_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'chat'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;
  end if;
end;
$$;

-- ============================================================================
-- 20261213000100_safety.sql
-- ============================================================================
-- Fase B: physical-safety features — user blocks and job reports.
-- Additive only: no existing flow changes.

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.user_profiles(id) on delete cascade,
  blocked_id uuid not null references public.user_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists idx_user_blocks_blocked on public.user_blocks (blocked_id);

create table if not exists public.job_reports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  reporter_id uuid not null references public.user_profiles(id) on delete cascade,
  reason text not null check (reason in (
    'penipuan','perampokan','pelecehan','tidak-aman','spam','lainnya'
  )),
  note text check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_job_reports_job on public.job_reports (job_id, created_at desc);
create index if not exists idx_job_reports_reporter on public.job_reports (reporter_id);

grant select, insert, delete on public.user_blocks to authenticated;
grant select, insert on public.job_reports to authenticated;

alter table public.user_blocks enable row level security;
alter table public.job_reports enable row level security;

drop policy if exists user_blocks_read on public.user_blocks;
create policy user_blocks_read on public.user_blocks
  for select to authenticated
  using (blocker_id = (select auth.uid()) or blocked_id = (select auth.uid()));

drop policy if exists user_blocks_insert on public.user_blocks;
create policy user_blocks_insert on public.user_blocks
  for insert to authenticated
  with check (blocker_id = (select auth.uid()));

drop policy if exists user_blocks_delete on public.user_blocks;
create policy user_blocks_delete on public.user_blocks
  for delete to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists job_reports_read on public.job_reports;
create policy job_reports_read on public.job_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

drop policy if exists job_reports_insert on public.job_reports;
create policy job_reports_insert on public.job_reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = p_a and blocked_id = p_b)
       or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

revoke all on function public.is_blocked(uuid, uuid) from public, anon;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;

-- claim_job: refuse when either party has blocked the other.
create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_fee bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if public.is_blocked(v_uid, v_job.requester_id) then
    raise exception 'JJ403 BLOCKED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if v_job.payment_method = 'cod' then
    if not public._cod_eligible(v_uid) then
      raise exception 'JJ403 COD_NOT_ELIGIBLE' using errcode = 'P0001';
    end if;
    if v_amount < public._setting_int('cod_min_idr', 10000)
       or v_amount > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
    v_fee := greatest(
      (v_amount * public._setting_int('cod_commission_pct', 10)) / 100,
      public._setting_int('cod_commission_min_idr', 0)
    );
    if v_fee > public._credit_remaining(v_uid) then
      raise exception 'JJ402 COD_DEBT_LIMIT' using errcode = 'P0001';
    end if;

    update public.micro_jobs
    set status = 'in_progress', solver_id = v_uid, agreed_price_idr = v_amount,
        funded_at = now(), started_at = now()
    where id = p_job_id;

    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'method', 'cod')
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'method', 'cod')
    );

    return query select p_job_id, 'in_progress'::text, v_amount;
    return;
  end if;

  update public.micro_jobs
  set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
  where id = p_job_id;

  perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
  );
  perform public._notify(
    v_uid,
    'job_funded',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
  );

  return query select p_job_id, 'funded'::text, v_amount;
end;
$$;

-- ============================================================================
-- 20261214000100_trust.sql
-- ============================================================================
-- Fase A: trust/verification scaffold. Additive and OFF by default, so the
-- existing flow is unchanged until flags are enabled. No raw KYC documents are
-- stored here — only status/reference from an external provider.

alter table public.user_profiles
  add column if not exists phone_verified_at timestamptz,
  add column if not exists identity_status text not null default 'unverified'
    check (identity_status in ('unverified','pending','verified','rejected')),
  add column if not exists identity_provider text,
  add column if not exists identity_ref text,
  add column if not exists identity_verified_at timestamptz,
  add column if not exists bank_name text,
  add column if not exists bank_account_masked text,
  add column if not exists bank_verified_at timestamptz;

insert into public.app_settings (key, value) values
  ('require_phone_for_cod', 'false'::jsonb),
  ('require_identity_for_cod', 'false'::jsonb),
  ('require_identity_over_idr', '0'::jsonb),
  ('trust_grandfather_before', to_jsonb(now()::text))
on conflict (key) do nothing;

create or replace function public._setting_text(p_key text, p_default text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value #>> '{}' from public.app_settings where key = p_key), p_default);
$$;

revoke all on function public._setting_text(text, text) from public, anon;
grant execute on function public._setting_text(text, text) to authenticated;

-- True when the user is identity-verified, or grandfathered (account created
-- before the cutoff captured when verification was enabled).
create or replace function public.is_identity_verified(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_profiles p
    where p.id = p_user
      and (
        p.identity_status = 'verified'
        or p.created_at < coalesce(
          nullif(public._setting_text('trust_grandfather_before', ''), '')::timestamptz,
          '1970-01-01'::timestamptz
        )
      )
  );
$$;

create or replace function public.is_phone_verified(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_profiles
    where id = p_user and phone_verified_at is not null
  );
$$;

revoke all on function public.is_identity_verified(uuid) from public, anon;
revoke all on function public.is_phone_verified(uuid) from public, anon;
grant execute on function public.is_identity_verified(uuid) to authenticated;
grant execute on function public.is_phone_verified(uuid) to authenticated;

-- claim_job: optional, flag-gated verification requirements (default OFF).
create or replace function public.claim_job(
  p_job_id uuid,
  p_idem_key text default null
)
returns table (job_id uuid, status text, agreed_price_idr bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_amount bigint;
  v_active int;
  v_fee bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'claim:' || p_job_id::text || ':' || coalesce((select auth.uid())::text, 'anon'));
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_claims', false) then
    raise exception 'JJ503 CLAIMS_PAUSED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_job.solver_id = v_uid and v_job.status in ('funded','in_progress','submitted','disputed','completed') then
    return query select v_job.id, v_job.status, coalesce(v_job.agreed_price_idr, v_job.price_idr);
    return;
  end if;
  if v_job.requester_id = v_uid then
    raise exception 'JJ400 CANNOT_CLAIM_OWN_JOB' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open','negotiating') then
    raise exception 'JJ410 JOB_TAKEN' using errcode = 'P0001';
  end if;

  if public.is_blocked(v_uid, v_job.requester_id) then
    raise exception 'JJ403 BLOCKED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.user_accounts
    where user_id = v_uid and suspended_until is not null and suspended_until > now()
  ) then
    raise exception 'JJ403 ACCOUNT_SUSPENDED' using errcode = 'P0001';
  end if;

  select count(*) into v_active
  from public.micro_jobs m
  where m.solver_id = v_uid and m.status in ('funded','in_progress');
  if v_active >= 2 then
    raise exception 'JJ429 TOO_MANY_ACTIVE_JOBS' using errcode = 'P0001';
  end if;

  v_amount := coalesce(v_job.agreed_price_idr, v_job.price_idr);

  if public._setting_bool('require_phone_for_cod', false)
     and v_job.payment_method = 'cod'
     and not public.is_phone_verified(v_uid) then
    raise exception 'JJ403 PHONE_REQUIRED' using errcode = 'P0001';
  end if;

  if not public.is_identity_verified(v_uid) then
    if v_job.payment_method = 'cod'
       and public._setting_bool('require_identity_for_cod', false) then
      raise exception 'JJ403 IDENTITY_REQUIRED' using errcode = 'P0001';
    end if;
    if public._setting_int('require_identity_over_idr', 0) > 0
       and v_amount >= public._setting_int('require_identity_over_idr', 0) then
      raise exception 'JJ403 IDENTITY_REQUIRED' using errcode = 'P0001';
    end if;
  end if;

  if v_job.payment_method = 'cod' then
    if not public._cod_eligible(v_uid) then
      raise exception 'JJ403 COD_NOT_ELIGIBLE' using errcode = 'P0001';
    end if;
    if v_amount < public._setting_int('cod_min_idr', 10000)
       or v_amount > public._setting_int('cod_max_idr', 500000) then
      raise exception 'JJ400 COD_AMOUNT' using errcode = 'P0001';
    end if;
    v_fee := greatest(
      (v_amount * public._setting_int('cod_commission_pct', 10)) / 100,
      public._setting_int('cod_commission_min_idr', 0)
    );
    if v_fee > public._credit_remaining(v_uid) then
      raise exception 'JJ402 COD_DEBT_LIMIT' using errcode = 'P0001';
    end if;

    update public.micro_jobs
    set status = 'in_progress', solver_id = v_uid, agreed_price_idr = v_amount,
        funded_at = now(), started_at = now()
    where id = p_job_id;

    perform public._notify(
      v_job.requester_id,
      'job_claimed',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid, 'method', 'cod')
    );
    perform public._notify(
      v_uid,
      'job_funded',
      jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'method', 'cod')
    );

    return query select p_job_id, 'in_progress'::text, v_amount;
    return;
  end if;

  update public.micro_jobs
  set status = 'funded', solver_id = v_uid, agreed_price_idr = v_amount, funded_at = now()
  where id = p_job_id;

  perform public._lock_escrow(p_job_id, v_uid, v_job.requester_id, v_amount, v_key);

  perform public._notify(
    v_job.requester_id,
    'job_claimed',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'solver_id', v_uid)
  );
  perform public._notify(
    v_uid,
    'job_funded',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title, 'escrow_idr', v_amount)
  );

  return query select p_job_id, 'funded'::text, v_amount;
end;
$$;

-- ============================================================================
-- 20261215000100_ekyc.sql
-- ============================================================================
-- Fase C: eKYC integration scaffold. The app only stores verification status
-- and the provider reference; documents stay with the vendor. A mock mode lets
-- the full flow run end-to-end without a vendor contract.

create table if not exists public.identity_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  provider text not null default 'mock',
  provider_ref text,
  status text not null default 'pending' check (status in ('pending','verified','rejected','expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_identity_sessions_user on public.identity_sessions (user_id, created_at desc);

grant select on public.identity_sessions to authenticated;
alter table public.identity_sessions enable row level security;

drop policy if exists identity_sessions_read_own on public.identity_sessions;
create policy identity_sessions_read_own on public.identity_sessions
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

insert into public.app_settings (key, value) values
  ('identity_provider', '"mock"'::jsonb),
  ('identity_mode', '"mock"'::jsonb)
on conflict (key) do nothing;

-- Server-only: apply a verification result. Called from the webhook and the
-- mock completion endpoint (service role).
create or replace function public.internal_set_identity(
  p_user_id uuid,
  p_status text,
  p_provider text,
  p_ref text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('pending','verified','rejected','expired') then
    raise exception 'JJ400 INVALID_IDENTITY_STATUS' using errcode = 'P0001';
  end if;

  update public.user_profiles
  set identity_status = p_status,
      identity_provider = coalesce(p_provider, identity_provider),
      identity_ref = coalesce(p_ref, identity_ref),
      identity_verified_at = case
        when p_status = 'verified' then now()
        else identity_verified_at
      end
  where id = p_user_id;

  update public.identity_sessions
  set status = p_status,
      provider_ref = coalesce(p_ref, provider_ref),
      updated_at = now()
  where user_id = p_user_id and status = 'pending';
end;
$$;

revoke all on function public.internal_set_identity(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.internal_set_identity(uuid, text, text, text) to service_role;

-- ============================================================================
-- 20261216000100_profile_pii.sql
-- ============================================================================
-- Fase 1: restrict profile columns exposed to authenticated users.
-- Sensitive verification/bank columns stay readable only by service_role.

revoke select on public.user_profiles from authenticated;

grant select (
  id,
  full_name,
  avatar_url,
  bio,
  avg_rating,
  rating_count,
  completed_jobs,
  level,
  created_at,
  phone_verified_at,
  identity_status
) on public.user_profiles to authenticated;

grant select, insert, update, delete on public.user_profiles to service_role;

-- ============================================================================
-- 20261216000200_admin_review_job.sql
-- ============================================================================
alter table public.micro_jobs
  add column if not exists admin_review_reason text;

create index if not exists idx_jobs_needs_review_cursor
  on public.micro_jobs (created_at desc, id desc)
  where status = 'needs_review';

create or replace function public.admin_review_job(
  p_job_id uuid,
  p_approve boolean,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_balance bigint;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_status text;
  v_action text;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_job_id is null or p_approve is null then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_reason, '')) > 500 then
    raise exception 'JJ400 INVALID_REASON' using errcode = 'P0001';
  end if;
  if not p_approve and v_reason is null then
    raise exception 'JJ400 REVIEW_REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select *
    into v_job
    from public.micro_jobs
    where id = p_job_id
    for update;

  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.status <> 'needs_review' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_approve then
    select wallet_balance_idr
      into v_balance
      from public.user_accounts
      where user_id = v_job.requester_id
      for update;

    if not found or coalesce(v_balance, 0) < v_job.price_idr then
      raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
    end if;

    v_status := 'open';
    v_action := 'admin_review_job_approved';
    v_reason := null;
  else
    v_status := 'rejected';
    v_action := 'admin_review_job_rejected';
  end if;

  update public.micro_jobs
    set status = v_status,
        admin_review_reason = v_reason
    where id = p_job_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    v_action,
    'micro_job',
    p_job_id,
    jsonb_build_object(
      'status', v_job.status,
      'admin_review_reason', v_job.admin_review_reason,
      'price_idr', v_job.price_idr
    ),
    jsonb_build_object(
      'status', v_status,
      'admin_review_reason', v_reason,
      'price_idr', v_job.price_idr
    )
  );

  perform public._notify(
    v_job.requester_id,
    case when p_approve then 'job_review_approved' else 'job_review_rejected' end,
    jsonb_build_object(
      'job_id', p_job_id,
      'title', v_job.title,
      'status', v_status,
      'reason', v_reason
    )
  );

  return v_status;
end;
$$;

revoke all on function public.admin_review_job(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_job(uuid, boolean, text) to authenticated;

-- ============================================================================
-- 20261216000300_admin_dispute_queue.sql
-- ============================================================================
create index if not exists idx_disputes_open_cursor
  on public.disputes (created_at desc, id desc)
  where resolved_at is null;

-- ============================================================================
-- 20261216000400_admin_report_updates.sql
-- ============================================================================
-- Admin-managed report status updates with append-only audit entries.
create index if not exists idx_reports_admin_queue
  on public.reports (status, created_at desc, id desc)
  where status in ('open', 'reviewing');

create index if not exists idx_job_reports_admin_queue
  on public.job_reports (status, created_at desc, id desc)
  where status in ('open', 'reviewing');

create or replace function public.admin_update_report(
  p_report_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_report public.reports%rowtype;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_report_id is null or p_status is null then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_status not in ('open', 'reviewing', 'actioned', 'dismissed') then
    raise exception 'JJ400 INVALID_REPORT_STATUS' using errcode = 'P0001';
  end if;

  select *
    into v_report
    from public.reports
    where id = p_report_id
    for update;

  if not found then
    raise exception 'JJ404 REPORT_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.reports
    set status = p_status
    where id = p_report_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_update_report',
    'report',
    p_report_id,
    jsonb_build_object('status', v_report.status),
    jsonb_build_object('status', p_status)
  );

  return p_status;
end;
$$;

create or replace function public.admin_update_job_report(
  p_report_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_report public.job_reports%rowtype;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_report_id is null or p_status is null then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_status not in ('open', 'reviewing', 'resolved', 'dismissed') then
    raise exception 'JJ400 INVALID_REPORT_STATUS' using errcode = 'P0001';
  end if;

  select *
    into v_report
    from public.job_reports
    where id = p_report_id
    for update;

  if not found then
    raise exception 'JJ404 JOB_REPORT_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.job_reports
    set status = p_status
    where id = p_report_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_update_job_report',
    'job_report',
    p_report_id,
    jsonb_build_object('status', v_report.status),
    jsonb_build_object('status', p_status)
  );

  return p_status;
end;
$$;

revoke all on function public.admin_update_report(uuid, text) from public, anon;
revoke all on function public.admin_update_job_report(uuid, text) from public, anon;
grant execute on function public.admin_update_report(uuid, text) to authenticated;
grant execute on function public.admin_update_job_report(uuid, text) to authenticated;

-- ============================================================================
-- 20261216000500_admin_users.sql
-- ============================================================================
create index if not exists idx_user_profiles_admin_cursor
  on public.user_profiles (created_at desc, id desc);

drop policy if exists user_blocks_admin_read on public.user_blocks;
create policy user_blocks_admin_read on public.user_blocks
  for select to authenticated
  using (public.is_admin());

create or replace function public.admin_set_suspension(
  p_user_id uuid,
  p_until timestamptz,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_account public.user_accounts%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_user_id is null or v_reason is null or char_length(v_reason) < 5
    or char_length(v_reason) > 500 then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'JJ400 INVALID_SUSPENSION_UNTIL' using errcode = 'P0001';
  end if;

  select *
    into v_account
    from public.user_accounts
    where user_id = p_user_id
    for update;

  if not found then
    raise exception 'JJ404 USER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_account.is_system then
    raise exception 'JJ403 SYSTEM_ACCOUNT' using errcode = 'P0001';
  end if;

  update public.user_accounts
    set suspended_until = p_until
    where user_id = p_user_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_set_suspension',
    'user',
    p_user_id,
    jsonb_build_object('suspended_until', v_account.suspended_until),
    jsonb_build_object(
      'suspended_until', p_until,
      'reason', v_reason
    )
  );

  perform public._notify(
    p_user_id,
    case when p_until is null then 'account_suspension_removed' else 'account_suspended' end,
    jsonb_build_object(
      'suspended_until', p_until,
      'reason', v_reason
    )
  );

  return case when p_until is null then 'unsuspended' else 'suspended' end;
end;
$$;

create or replace function public.admin_review_identity(
  p_session_id uuid,
  p_approve boolean,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_session public.identity_sessions%rowtype;
  v_identity_status text;
  v_pending_ids uuid[];
  v_next_status text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_session_id is null or p_approve is null
    or char_length(coalesce(v_note, '')) > 500 then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if not p_approve and v_note is null then
    raise exception 'JJ400 IDENTITY_REVIEW_NOTE_REQUIRED' using errcode = 'P0001';
  end if;

  select *
    into v_session
    from public.identity_sessions
    where id = p_session_id;

  if not found then
    raise exception 'JJ404 IDENTITY_SESSION_NOT_FOUND' using errcode = 'P0001';
  end if;

  select identity_status
    into v_identity_status
    from public.user_profiles
    where id = v_session.user_id
    for update;

  if not found then
    raise exception 'JJ404 USER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_identity_status <> 'pending' then
    raise exception 'JJ409 IDENTITY_NOT_PENDING' using errcode = 'P0001';
  end if;

  select *
    into v_session
    from public.identity_sessions
    where id = p_session_id
    for update;

  if v_session.status <> 'pending' then
    raise exception 'JJ409 IDENTITY_SESSION_NOT_PENDING' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(id order by id), array[]::uuid[])
    into v_pending_ids
    from public.identity_sessions
    where user_id = v_session.user_id
      and status = 'pending';

  v_next_status := case when p_approve then 'verified' else 'rejected' end;

  update public.identity_sessions
    set status = v_next_status,
        updated_at = now()
    where user_id = v_session.user_id
      and status = 'pending';

  update public.user_profiles
    set identity_status = v_next_status,
        identity_provider = coalesce(v_session.provider, identity_provider),
        identity_ref = coalesce(v_session.provider_ref, identity_ref),
        identity_verified_at = case
          when p_approve then now()
          else identity_verified_at
        end
    where id = v_session.user_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_review_identity',
    'identity_session',
    p_session_id,
    jsonb_build_object(
      'identity_status', v_identity_status,
      'session_status', v_session.status,
      'pending_session_ids', v_pending_ids
    ),
    jsonb_build_object(
      'identity_status', v_next_status,
      'session_status', v_next_status,
      'review_note', v_note
    )
  );

  perform public._notify(
    v_session.user_id,
    case when p_approve then 'identity_verified' else 'identity_rejected' end,
    jsonb_build_object('status', v_next_status, 'note', v_note)
  );

  return v_next_status;
end;
$$;

revoke all on function public.admin_set_suspension(uuid, timestamptz, text) from public, anon;
revoke all on function public.admin_review_identity(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_suspension(uuid, timestamptz, text) to authenticated;
grant execute on function public.admin_review_identity(uuid, boolean, text) to authenticated;

-- ============================================================================
-- 20261217000100_ops_hardening.sql
-- ============================================================================
-- Fase 3 (ops/keamanan): tutup celah sisa audit.
-- 1) `_setting_bool`/`_setting_int` jangan anon-callable (internal saja).
-- 2) Bucket `proofs` hanya menerima gambar (selaras dengan app).
-- 3) Batalkan pembayaran pending yang kedaluwarsa lewat cron.

-- 1) Internal setting helpers: cabut akses publik/anon.
revoke all on function public._setting_bool(text, boolean) from public, anon;
revoke all on function public._setting_int(text, bigint) from public, anon;
grant execute on function public._setting_bool(text, boolean) to authenticated;
grant execute on function public._setting_int(text, bigint) to authenticated;

-- 2) proofs: persempit mime allow-list ke gambar.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
    set allowed_mime_types = array['image/jpeg','image/png','image/webp']
    where id = 'proofs';
  end if;
end;
$$;

-- 3) Auto-expire pembayaran pending yang lewat batas waktu.
create or replace function public.expire_stale_payments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec record;
  v_count integer := 0;
begin
  for v_rec in
    select order_id from public.payments
    where status = 'pending' and expires_at < now()
    for update skip locked
  loop
    perform public.internal_mark_payment_failed(
      v_rec.order_id,
      'expire',
      jsonb_build_object('source', 'cron')
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_stale_payments() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jj-expire-payments', '*/5 * * * *', 'select public.expire_stale_payments();');
  end if;
end;
$$;

-- ============================================================================
-- 20261217000200_admin_settings.sql
-- ============================================================================
insert into public.app_settings (key, value) values
  ('kill_claims', 'false'::jsonb),
  ('kill_withdraw', 'false'::jsonb),
  ('kill_ai', 'false'::jsonb)
on conflict (key) do nothing;

create or replace function public.admin_set_setting(
  p_key text,
  p_value jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_before jsonb;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_key is null
    or p_key not in ('kill_claims', 'kill_withdraw', 'kill_ai')
    or p_value is null
    or jsonb_typeof(p_value) <> 'boolean' then
    raise exception 'JJ400 INVALID_SETTING' using errcode = 'P0001';
  end if;

  select value
    into v_before
    from public.app_settings
    where key = p_key
    for update;

  if not found then
    raise exception 'JJ404 SETTING_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.app_settings
    set value = p_value
    where key = p_key;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    before,
    after
  )
  values (
    v_admin,
    'admin_set_setting',
    p_key,
    jsonb_build_object('key', p_key, 'value', v_before),
    jsonb_build_object('key', p_key, 'value', p_value)
  );

  return (p_value #>> '{}')::boolean;
end;
$$;

revoke all on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;

-- ============================================================================
-- 20261217000300_ai_killswitch.sql
-- ============================================================================
-- Expose the kill_ai flag so the AI route handler can pause AI on demand.
create or replace function public.ai_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public._setting_bool('kill_ai', false);
$$;

revoke all on function public.ai_enabled() from public, anon;
grant execute on function public.ai_enabled() to authenticated;

-- ============================================================================
-- 20261217000400_admin_audit_cursor.sql
-- ============================================================================
create index if not exists idx_admin_audit_cursor
  on public.admin_audit_log (created_at desc, id desc);

-- ============================================================================
-- 20261218000100_action_idempotency_and_solver_guard.sql
-- ============================================================================
-- Defense-in-depth: a job that already has a solver cannot be reassigned to another account.
create or replace function public._guard_job_solver()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.solver_id is not null
     and old.solver_id is not null
     and new.solver_id <> old.solver_id then
    raise exception 'JJ409 JOB_ALREADY_ASSIGNED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_job_solver on public.micro_jobs;
create trigger trg_guard_job_solver
  before update of solver_id on public.micro_jobs
  for each row execute function public._guard_job_solver();

revoke all on function public._guard_job_solver() from public, anon, authenticated;

-- A cancelled job can be claimed again by the same solver. The old claim key must
-- not suppress the new escrow lock after the previous one was refunded.
create or replace function public._lock_escrow(
  p_job_id uuid,
  p_solver_id uuid,
  p_requester_id uuid,
  p_amount_idr bigint,
  p_idem_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet bigint;
  v_escrow bigint;
  v_remaining bigint;
  v_pay_wallet bigint;
  v_pay_credit bigint;
  v_key text := p_idem_key;
begin
  if exists (
    select 1
    from public.wallet_transactions w
    where w.idempotency_key = p_idem_key
      and not exists (
        select 1
        from public.wallet_transactions r
        where r.job_id = p_job_id
          and r.tx_type in ('escrow_refund', 'escrow_release')
          and r.created_at > w.created_at
      )
  ) then
    return;
  end if;

  if exists (select 1 from public.wallet_transactions where idempotency_key = p_idem_key) then
    v_key := p_idem_key || ':' || gen_random_uuid()::text;
  end if;

  select wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow
  from public.user_accounts where user_id = p_requester_id for update;

  v_remaining := public._credit_remaining(p_requester_id);
  if v_wallet is null or v_wallet + v_remaining < p_amount_idr then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  v_pay_wallet := least(v_wallet, p_amount_idr);
  v_pay_credit := p_amount_idr - v_pay_wallet;

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - v_pay_wallet,
      escrow_balance_idr = escrow_balance_idr + p_amount_idr,
      credit_debt_idr = credit_debt_idr + v_pay_credit
  where user_id = p_requester_id
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  insert into public.wallet_transactions (
    user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    p_requester_id, p_job_id, 'escrow_lock', -v_pay_wallet, p_amount_idr,
    v_wallet, v_escrow, v_key
  );

  if v_pay_credit > 0 then
    insert into public.wallet_transactions (
      user_id, job_id, tx_type, amount_idr, escrow_delta_idr,
      balance_after_idr, escrow_after_idr, idempotency_key
    ) values (
      p_requester_id, p_job_id, 'credit_borrow', v_pay_credit, 0,
      v_wallet, v_escrow, v_key || ':credit'
    ) on conflict (idempotency_key) do nothing;
  end if;
end;
$$;

-- Make repeated financial submissions return the first successful result instead of
-- racing on the unique idempotency key.
create or replace function public.redeem_points(
  p_points integer,
  p_idem_key text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_min integer := public._setting_int('min_redeem_points', 500)::integer;
  v_value_per_point bigint := public._setting_int('point_value_idr', 10);
  v_value bigint;
  v_credit bigint;
  v_wallet bigint;
  v_escrow bigint;
  v_points int;
  v_existing bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'redeem:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_points is null or p_points < v_min or p_points % 100 <> 0 then
    raise exception 'JJ400 INVALID_POINTS' using errcode = 'P0001';
  end if;

  perform 1 from public.user_accounts where user_id = v_uid for update;

  select amount_idr into v_existing
  from public.wallet_transactions
  where user_id = v_uid and idempotency_key = v_key and tx_type = 'point_redeem';
  if found then
    return v_existing;
  end if;

  v_value := p_points * v_value_per_point;
  v_credit := public._settle_cod_debt(v_uid, v_value);

  update public.user_accounts
  set reward_points = reward_points - p_points,
      wallet_balance_idr = wallet_balance_idr + v_credit
  where user_id = v_uid and reward_points >= p_points
  returning wallet_balance_idr, escrow_balance_idr, reward_points
  into v_wallet, v_escrow, v_points;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_POINTS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr, points_delta,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'point_redeem', v_value, 0, -p_points,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'points_redeemed',
    jsonb_build_object('points', p_points, 'value_idr', v_value, 'credited_idr', v_credit)
  );

  return v_credit;
end;
$$;

create or replace function public.request_withdrawal(
  p_amount_idr bigint,
  p_idem_key text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_wallet bigint;
  v_escrow bigint;
  v_existing bigint;
  v_key text := coalesce(nullif(p_idem_key, ''), 'withdraw:' || gen_random_uuid()::text);
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if public._setting_bool('kill_withdraw', false) then
    raise exception 'JJ503 WITHDRAWALS_PAUSED' using errcode = 'P0001';
  end if;
  if p_amount_idr is null or p_amount_idr <= 0 then
    raise exception 'JJ400 INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  perform 1 from public.user_accounts where user_id = v_uid for update;

  select amount_idr into v_existing
  from public.wallet_transactions
  where user_id = v_uid and idempotency_key = v_key and tx_type = 'withdrawal';
  if found then
    return 'requested';
  end if;

  perform public._settle_cod_debt_from_wallet(v_uid);

  update public.user_accounts
  set wallet_balance_idr = wallet_balance_idr - p_amount_idr
  where user_id = v_uid and wallet_balance_idr >= p_amount_idr
  returning wallet_balance_idr, escrow_balance_idr into v_wallet, v_escrow;

  if not found then
    raise exception 'JJ402 INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (
    user_id, tx_type, amount_idr, escrow_delta_idr,
    balance_after_idr, escrow_after_idr, idempotency_key
  ) values (
    v_uid, 'withdrawal', -p_amount_idr, 0,
    v_wallet, v_escrow, v_key
  );

  perform public._notify(
    v_uid,
    'withdrawal_requested',
    jsonb_build_object('amount_idr', p_amount_idr)
  );

  return 'requested';
end;
$$;

-- ============================================================================
-- 20261218000200_review_rating_aggregate.sql
-- ============================================================================
-- Reviews were stored but never aggregated into user_profiles, so rating/review
-- counters stayed at 0 and reviews only appeared after the 72h reveal cron.
create or replace function public._recompute_profile_rating(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.user_profiles p
  set avg_rating = agg.avg,
      rating_count = agg.cnt
  from (
    select round(avg(rating)::numeric, 2) as avg, count(*)::int as cnt
    from public.job_reviews
    where reviewee_id = p_user_id
      and revealed_at is not null
  ) agg
  where p.id = p_user_id;
$$;

-- Double-blind: reveal both reviews as soon as both parties have reviewed.
create or replace function public._review_reveal_if_pair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revealed_at is null
     and exists (
       select 1 from public.job_reviews
       where job_id = new.job_id and reviewer_id <> new.reviewer_id
     ) then
    new.revealed_at := now();
  end if;
  return new;
end;
$$;

create or replace function public._review_reveal_counterpart()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revealed_at is not null then
    update public.job_reviews
    set revealed_at = now()
    where job_id = new.job_id
      and reviewer_id <> new.reviewer_id
      and revealed_at is null;
  end if;
  return new;
end;
$$;

create or replace function public._review_rating_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public._recompute_profile_rating(old.reviewee_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and old.reviewee_id is distinct from new.reviewee_id then
    perform public._recompute_profile_rating(old.reviewee_id);
  end if;
  perform public._recompute_profile_rating(new.reviewee_id);
  return new;
end;
$$;

drop trigger if exists trg_review_reveal_pair on public.job_reviews;
create trigger trg_review_reveal_pair
  before insert on public.job_reviews
  for each row execute function public._review_reveal_if_pair();

drop trigger if exists trg_review_reveal_counterpart on public.job_reviews;
create trigger trg_review_reveal_counterpart
  after insert on public.job_reviews
  for each row execute function public._review_reveal_counterpart();

drop trigger if exists trg_review_rating_sync on public.job_reviews;
create trigger trg_review_rating_sync
  after insert or update or delete on public.job_reviews
  for each row execute function public._review_rating_sync();

revoke all on function public._recompute_profile_rating(uuid) from public, anon, authenticated;
revoke all on function public._review_reveal_if_pair() from public, anon, authenticated;
revoke all on function public._review_reveal_counterpart() from public, anon, authenticated;
revoke all on function public._review_rating_sync() from public, anon, authenticated;

-- Siapsuruh v3.0 reference seed.
-- No demo accounts are inserted here: create users through Supabase Auth so
-- the on_auth_user_created trigger can provision their profile and account.

insert into public.job_categories (slug, label, mode_hint, price_floor_idr) values
  ('angkut-barang', 'Angkat Barang', 'offline', 20000),
  ('antri-belanja', 'Antri & Belanja', 'offline', 15000),
  ('desain', 'Desain', 'online', 30000),
  ('kebersihan', 'Kebersihan', 'offline', 20000),
  ('perbaikan', 'Perbaikan', 'offline', 25000),
  ('kurir', 'Kurir', 'offline', 15000),
  ('lainnya', 'Lainnya', 'both', 15000)
on conflict (slug) do update
set label = excluded.label,
    mode_hint = excluded.mode_hint,
    price_floor_idr = excluded.price_floor_idr;

insert into public.app_settings (key, value) values
  ('platform_fee_pct', '0'::jsonb),
  ('topup_daily_cap_idr', '500000'::jsonb),
  ('checkin_radius_m', '150'::jsonb),
  ('checkin_max_accuracy_m', '100'::jsonb),
  ('kill_claims', 'false'::jsonb),
  ('kill_withdraw', 'false'::jsonb),
  ('kill_ai', 'false'::jsonb),
  ('point_value_idr', '10'::jsonb),
  ('min_redeem_points', '500'::jsonb),
  ('auto_release_hours', '24'::jsonb),
  ('min_withdrawal_idr', '25000'::jsonb),
  ('max_active_jobs_per_solver', '2'::jsonb)
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

-- Promote an existing account to admin after it has signed up:
-- insert into public.admin_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'admin@example.com'
-- on conflict (user_id) do update set role = excluded.role;

commit;

-- ============================================================================
-- Bootstrap admin (jalankan terpisah SETELAH akun admin mendaftar lewat app):
--
-- insert into public.admin_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'admin@example.com'
-- on conflict (user_id) do update set role = excluded.role;
--
-- MFA aal2 tetap harus didaftarkan dari Dashboard > Authentication > Users.
-- ============================================================================
