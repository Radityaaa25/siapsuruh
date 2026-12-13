-- Expose the kill_ai flag so the AI route handler can pause AI on demand.
create or replace function public.ai_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public._setting_bool('kill_ai', false);
$$;

revoke all on function public.ai_enabled() from public, anon;
grant execute on function public.ai_enabled() to authenticated;
