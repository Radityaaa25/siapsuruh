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
