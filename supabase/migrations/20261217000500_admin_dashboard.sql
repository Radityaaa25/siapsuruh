create or replace function public.admin_dashboard_stats()
returns table (
  pending_review_jobs integer,
  open_disputes integer,
  reports_today integer,
  wallet_mismatches integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today_start timestamptz;
  v_tomorrow_start timestamptz;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;

  v_today_start :=
    date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
  v_tomorrow_start := v_today_start + interval '1 day';

  select count(*)::integer
    into pending_review_jobs
    from public.micro_jobs
    where status = 'needs_review';

  select count(*)::integer
    into open_disputes
    from public.disputes
    where resolved_at is null;

  select (
    (select count(*)::integer from public.reports
      where created_at >= v_today_start and created_at < v_tomorrow_start)
    +
    (select count(*)::integer from public.job_reports
      where created_at >= v_today_start and created_at < v_tomorrow_start)
  )
    into reports_today;

  wallet_mismatches := public.reconcile_wallets();
  return next;
end;
$$;

revoke all on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated;
