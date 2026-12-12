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
-- Keep the original file name so the UI shows a friendly label instead of the
-- long storage path.
alter table public.job_proofs
  add column if not exists file_name text
    check (file_name is null or char_length(file_name) <= 200);

-- ============================================================================
-- Security hardening (guarded, safe to re-run)
-- ============================================================================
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

do $$
begin
  if to_regclass('public.payments') is not null then
    execute 'revoke all on table public.payments from anon';
    execute 'revoke insert, update, delete on table public.payments from authenticated';
    execute 'grant select on table public.payments to authenticated';
  end if;
end;
$$;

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

do $$
begin
  if to_regclass('public.app_settings') is not null then
    execute 'drop policy if exists app_settings_read on public.app_settings';
    execute 'create policy app_settings_read on public.app_settings for select to authenticated using (public.is_admin())';
  end if;
end;
$$;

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


-- ===== Fase 3: two-location jobs (20261211001100) =====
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


-- ===== Fase 4: chat photos (20261212000100) =====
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


-- ===== Fase B: safety (20261213000100) =====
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


-- ===== Fase A: trust/verification (20261214000100) =====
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


-- ===== Fase C: eKYC (20261215000100) =====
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


-- ===== Fase 1: profile PII column grants (20261216000100) =====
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