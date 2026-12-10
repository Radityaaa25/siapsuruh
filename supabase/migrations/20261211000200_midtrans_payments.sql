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
