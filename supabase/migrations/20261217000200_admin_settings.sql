insert into public.app_settings (key, value) values
  ('kill_claims', 'false'::jsonb),
  ('kill_withdraw', 'false'::jsonb),
  ('kill_ai', 'false'::jsonb)
on conflict (key) do nothing;

create or replace function public.admin_set_setting(
  p_key text,
  p_value jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_before jsonb;
begin
  if not public.is_admin() then
    raise exception 'JJ403 ADMIN_ONLY' using errcode = 'P0001';
  end if;
  if p_key is null
    or p_key not in ('kill_claims', 'kill_withdraw', 'kill_ai')
    or p_value is null
    or jsonb_typeof(p_value) <> 'boolean' then
    raise exception 'JJ400 INVALID_SETTING' using errcode = 'P0001';
  end if;

  select value
    into v_before
    from public.app_settings
    where key = p_key
    for update;

  if not found then
    raise exception 'JJ404 SETTING_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.app_settings
    set value = p_value
    where key = p_key;

  insert into public.admin_audit_log (
    admin_id,
    action,
    target_type,
    before,
    after
  )
  values (
    v_admin,
    'admin_set_setting',
    p_key,
    jsonb_build_object('key', p_key, 'value', v_before),
    jsonb_build_object('key', p_key, 'value', p_value)
  );

  return (p_value #>> '{}')::boolean;
end;
$$;

revoke all on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;
