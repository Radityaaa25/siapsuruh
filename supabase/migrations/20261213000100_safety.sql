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
