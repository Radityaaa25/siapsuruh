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
