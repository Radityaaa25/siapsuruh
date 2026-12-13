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
