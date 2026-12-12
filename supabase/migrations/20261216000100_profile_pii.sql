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