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
