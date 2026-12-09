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
