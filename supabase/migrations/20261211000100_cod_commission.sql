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
