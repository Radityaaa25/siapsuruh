create index if not exists idx_user_profiles_admin_cursor
  on public.user_profiles (created_at desc, id desc);

drop policy if exists user_blocks_admin_read on public.user_blocks;
create policy user_blocks_admin_read on public.user_blocks
  for select to authenticated
  using (public.is_admin());

create or replace function public.admin_set_suspension(
  p_user_id uuid,
  p_until timestamptz,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_account public.user_accounts%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_user_id is null or v_reason is null or char_length(v_reason) < 5
    or char_length(v_reason) > 500 then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'JJ400 INVALID_SUSPENSION_UNTIL' using errcode = 'P0001';
  end if;

  select *
    into v_account
    from public.user_accounts
    where user_id = p_user_id
    for update;

  if not found then
    raise exception 'JJ404 USER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_account.is_system then
    raise exception 'JJ403 SYSTEM_ACCOUNT' using errcode = 'P0001';
  end if;

  update public.user_accounts
    set suspended_until = p_until
    where user_id = p_user_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_set_suspension',
    'user',
    p_user_id,
    jsonb_build_object('suspended_until', v_account.suspended_until),
    jsonb_build_object(
      'suspended_until', p_until,
      'reason', v_reason
    )
  );

  perform public._notify(
    p_user_id,
    case when p_until is null then 'account_suspension_removed' else 'account_suspended' end,
    jsonb_build_object(
      'suspended_until', p_until,
      'reason', v_reason
    )
  );

  return case when p_until is null then 'unsuspended' else 'suspended' end;
end;
$$;

create or replace function public.admin_review_identity(
  p_session_id uuid,
  p_approve boolean,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_session public.identity_sessions%rowtype;
  v_identity_status text;
  v_pending_ids uuid[];
  v_next_status text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_session_id is null or p_approve is null
    or char_length(coalesce(v_note, '')) > 500 then
    raise exception 'JJ400 INVALID_INPUT' using errcode = 'P0001';
  end if;
  if not p_approve and v_note is null then
    raise exception 'JJ400 IDENTITY_REVIEW_NOTE_REQUIRED' using errcode = 'P0001';
  end if;

  select *
    into v_session
    from public.identity_sessions
    where id = p_session_id;

  if not found then
    raise exception 'JJ404 IDENTITY_SESSION_NOT_FOUND' using errcode = 'P0001';
  end if;

  select identity_status
    into v_identity_status
    from public.user_profiles
    where id = v_session.user_id
    for update;

  if not found then
    raise exception 'JJ404 USER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_identity_status <> 'pending' then
    raise exception 'JJ409 IDENTITY_NOT_PENDING' using errcode = 'P0001';
  end if;

  select *
    into v_session
    from public.identity_sessions
    where id = p_session_id
    for update;

  if v_session.status <> 'pending' then
    raise exception 'JJ409 IDENTITY_SESSION_NOT_PENDING' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(id order by id), array[]::uuid[])
    into v_pending_ids
    from public.identity_sessions
    where user_id = v_session.user_id
      and status = 'pending';

  v_next_status := case when p_approve then 'verified' else 'rejected' end;

  update public.identity_sessions
    set status = v_next_status,
        updated_at = now()
    where user_id = v_session.user_id
      and status = 'pending';

  update public.user_profiles
    set identity_status = v_next_status,
        identity_provider = coalesce(v_session.provider, identity_provider),
        identity_ref = coalesce(v_session.provider_ref, identity_ref),
        identity_verified_at = case
          when p_approve then now()
          else identity_verified_at
        end
    where id = v_session.user_id;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    target_id,
    before,
    after
  )
  values (
    v_admin,
    'admin_review_identity',
    'identity_session',
    p_session_id,
    jsonb_build_object(
      'identity_status', v_identity_status,
      'session_status', v_session.status,
      'pending_session_ids', v_pending_ids
    ),
    jsonb_build_object(
      'identity_status', v_next_status,
      'session_status', v_next_status,
      'review_note', v_note
    )
  );

  perform public._notify(
    v_session.user_id,
    case when p_approve then 'identity_verified' else 'identity_rejected' end,
    jsonb_build_object('status', v_next_status, 'note', v_note)
  );

  return v_next_status;
end;
$$;

revoke all on function public.admin_set_suspension(uuid, timestamptz, text) from public, anon;
revoke all on function public.admin_review_identity(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_suspension(uuid, timestamptz, text) to authenticated;
grant execute on function public.admin_review_identity(uuid, boolean, text) to authenticated;
