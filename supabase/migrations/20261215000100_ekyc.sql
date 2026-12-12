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
