-- Security hardening: functions added in the COD/Midtrans migrations kept the
-- default PUBLIC EXECUTE grant, so any (even anonymous) caller could invoke
-- money-moving SECURITY DEFINER functions. Lock them down and tighten a few
-- policies. Everything is guarded so this file is safe to re-run and does not
-- depend on optional migrations being present.

-- Internal helpers: no client role may execute them directly.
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

-- Payment state transitions may only be triggered by the server (service role).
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

-- payments: read-only for the parties, writes only via service role.
do $$
begin
  if to_regclass('public.payments') is not null then
    execute 'revoke all on table public.payments from anon';
    execute 'revoke insert, update, delete on table public.payments from authenticated';
    execute 'grant select on table public.payments to authenticated';
  end if;
end;
$$;

-- A bidder only keeps access while their offer is still pending. Once accepted
-- they are the solver (job party); once rejected/withdrawn they lose access.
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

-- Operational settings (limits, kill switches) are not public.
do $$
begin
  if to_regclass('public.app_settings') is not null then
    execute 'drop policy if exists app_settings_read on public.app_settings';
    execute 'create policy app_settings_read on public.app_settings for select to authenticated using (public.is_admin())';
  end if;
end;
$$;

-- Lock down the public avatars bucket: images only, max 5 MB.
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
