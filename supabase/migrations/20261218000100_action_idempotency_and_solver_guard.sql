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
