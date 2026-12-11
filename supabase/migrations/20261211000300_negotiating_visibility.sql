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
