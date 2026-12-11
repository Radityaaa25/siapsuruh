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
