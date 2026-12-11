-- Security hardening: functions added in the COD/Midtrans migrations kept the
-- default PUBLIC EXECUTE grant, so any (even anonymous) caller could invoke
-- money-moving SECURITY DEFINER functions. Lock them down and tighten a few
-- policies.

-- Internal helpers: no client role may execute them directly.
revoke all on function public._cod_eligible(uuid) from public, anon, authenticated;
revoke all on function public._settle_cod_debt(uuid, bigint) from public, anon, authenticated;
revoke all on function public._settle_cod_debt_from_wallet(uuid) from public, anon, authenticated;
revoke all on function public._complete_cod(uuid) from public, anon, authenticated;
revoke all on function public._lock_escrow(uuid, uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public._release_escrow(uuid, text) from public, anon, authenticated;
revoke all on function public._refund_escrow(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public._credit_limit(uuid) from public, anon, authenticated;
revoke all on function public._credit_remaining(uuid) from public, anon, authenticated;

-- Payment state transitions may only be triggered by the server (service role).
revoke all on function public.internal_mark_payment_paid(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.internal_mark_payment_failed(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.internal_mark_payment_paid(text, text, jsonb) to service_role;
grant execute on function public.internal_mark_payment_failed(text, text, jsonb) to service_role;

-- payments: read-only for the parties, writes only via service role.
revoke all on table public.payments from anon;
revoke insert, update, delete on table public.payments from authenticated;
grant select on table public.payments to authenticated;

-- A bidder only keeps access while their offer is still pending. Once accepted
-- they are the solver (job party); once rejected/withdrawn they lose access.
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
      and o.status = 'pending'
  );
$$;

revoke all on function public.is_job_bidder(uuid) from public, anon;
grant execute on function public.is_job_bidder(uuid) to authenticated;

-- Operational settings (limits, kill switches) are not public.
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings
  for select to authenticated
  using (public.is_admin());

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
