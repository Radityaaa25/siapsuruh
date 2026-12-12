-- Fase 3: two-location jobs (pickup + destination) with per-stop proofs.

alter table public.micro_jobs
  add column if not exists is_route boolean not null default false,
  add column if not exists route_distance_m integer
    check (route_distance_m is null or route_distance_m >= 0);

insert into public.app_settings (key, value) values
  ('route_per_km_idr', '2000'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

create table if not exists public.job_stops (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  seq integer not null check (seq >= 0 and seq <= 9),
  kind text not null check (kind in ('pickup','destination','waypoint')),
  label text not null check (char_length(label) between 2 and 120),
  area_label text,
  geom_public geography(point,4326),
  created_at timestamptz not null default now(),
  unique (job_id, seq)
);
create index if not exists idx_job_stops_job on public.job_stops (job_id, seq);

create table if not exists public.job_stop_locations_private (
  stop_id uuid primary key references public.job_stops(id) on delete cascade,
  job_id uuid not null references public.micro_jobs(id) on delete cascade,
  geom geography(point,4326) not null,
  address_text text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists idx_job_stop_private_job on public.job_stop_locations_private (job_id);

alter table public.job_proofs
  add column if not exists stop_id uuid references public.job_stops(id) on delete set null;

grant select on public.job_stops to authenticated;
grant select on public.job_stop_locations_private to authenticated;

alter table public.job_stops enable row level security;
alter table public.job_stop_locations_private enable row level security;

drop policy if exists job_stops_read on public.job_stops;
create policy job_stops_read on public.job_stops
  for select to authenticated
  using (
    exists (
      select 1
      from public.micro_jobs j
      where j.id = job_id
        and (
          j.status = 'open'
          or j.requester_id = (select auth.uid())
          or j.solver_id = (select auth.uid())
          or public.is_job_bidder(j.id)
          or public.is_admin()
        )
    )
  );

drop policy if exists job_stop_private_read on public.job_stop_locations_private;
create policy job_stop_private_read on public.job_stop_locations_private
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or (
            j.solver_id = (select auth.uid())
            and j.status in ('funded','in_progress','submitted','disputed','completed')
          )
        )
    )
  );

-- Server-only: persist stops + exact locations and derive route distance.
create or replace function public.internal_set_job_stops(
  p_job_id uuid,
  p_stops jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_stop jsonb;
  v_index integer := 0;
  v_count integer;
  v_stop_id uuid;
  v_lat double precision;
  v_lng double precision;
  v_kind text;
  v_prev geography;
  v_current geography;
  v_public geography;
  v_distance double precision := 0;
begin
  if p_job_id is null or not exists (select 1 from public.micro_jobs where id = p_job_id) then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_stops is null or jsonb_typeof(p_stops) <> 'array' then
    raise exception 'JJ422 STOPS_INVALID' using errcode = 'P0001';
  end if;
  v_count := jsonb_array_length(p_stops);
  if v_count < 2 or v_count > 10 then
    raise exception 'JJ422 STOPS_INVALID' using errcode = 'P0001';
  end if;

  delete from public.job_stops where job_id = p_job_id;

  for v_stop in select value from jsonb_array_elements(p_stops) loop
    v_lat := (v_stop->>'lat')::double precision;
    v_lng := (v_stop->>'lng')::double precision;
    if v_lat is null or v_lng is null
       or v_lat < -90 or v_lat > 90 or v_lng < -180 or v_lng > 180 then
      raise exception 'JJ422 STOP_COORDS_INVALID' using errcode = 'P0001';
    end if;
    if coalesce(char_length(btrim(v_stop->>'label')), 0) < 2 then
      raise exception 'JJ422 STOP_LABEL_INVALID' using errcode = 'P0001';
    end if;
    if coalesce(char_length(btrim(v_stop->>'address')), 0) < 8 then
      raise exception 'JJ422 STOP_ADDRESS_REQUIRED' using errcode = 'P0001';
    end if;

    v_kind := nullif(btrim(coalesce(v_stop->>'kind', '')), '');
    if v_kind is null then
      v_kind := case
        when v_index = 0 then 'pickup'
        when v_index = v_count - 1 then 'destination'
        else 'waypoint'
      end;
    end if;
    if v_kind not in ('pickup','destination','waypoint') then
      raise exception 'JJ422 STOP_KIND_INVALID' using errcode = 'P0001';
    end if;

    v_current := st_setsrid(st_makepoint(v_lng, v_lat), 4326)::geography;
    if v_prev is not null then
      v_distance := v_distance + st_distance(v_prev, v_current);
    end if;
    v_prev := v_current;

    -- Public stop marker is jittered so exact coordinates stay private until agreed.
    v_public := st_project(v_current, 200 + random() * 100, radians(random() * 360));

    insert into public.job_stops (job_id, seq, kind, label, area_label, geom_public)
    values (
      p_job_id,
      v_index,
      v_kind,
      btrim(v_stop->>'label'),
      nullif(btrim(coalesce(v_stop->>'area', '')), ''),
      v_public
    )
    returning id into v_stop_id;

    insert into public.job_stop_locations_private (stop_id, job_id, geom, address_text, notes)
    values (
      v_stop_id,
      p_job_id,
      v_current,
      btrim(v_stop->>'address'),
      nullif(btrim(coalesce(v_stop->>'notes', '')), '')
    );

    v_index := v_index + 1;
  end loop;

  update public.micro_jobs
  set is_route = true,
      route_distance_m = round(v_distance)::integer
  where id = p_job_id;
end;
$$;

revoke all on function public.internal_set_job_stops(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.internal_set_job_stops(uuid, jsonb) to service_role;

-- Client-read helper: public area coords always, exact coords/address when RLS allows.
create or replace function public.job_stops_for(p_job_ids uuid[])
returns table (
  id uuid,
  job_id uuid,
  seq integer,
  kind text,
  label text,
  area_label text,
  public_lat double precision,
  public_lng double precision,
  private_lat double precision,
  private_lng double precision,
  address_text text,
  notes text
)
language sql
stable
security invoker
set search_path = pg_catalog, public, extensions, pg_temp
as $$
  select
    s.id,
    s.job_id,
    s.seq,
    s.kind,
    s.label,
    s.area_label,
    st_y(s.geom_public::geometry),
    st_x(s.geom_public::geometry),
    st_y(l.geom::geometry),
    st_x(l.geom::geometry),
    l.address_text,
    l.notes
  from public.job_stops s
  left join public.job_stop_locations_private l on l.stop_id = s.id
  where s.job_id = any(p_job_ids)
  order by s.job_id, s.seq;
$$;

revoke all on function public.job_stops_for(uuid[]) from public, anon;
grant execute on function public.job_stops_for(uuid[]) to authenticated;

-- start_job: attach pickup check-in to the pickup stop when the job is a route.
create or replace function public.start_job(
  p_job_id uuid,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy_m numeric default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
  v_private public.job_locations_private%rowtype;
  v_point geography;
  v_stop uuid;
  v_radius bigint := public._setting_int('checkin_radius_m', 150);
  v_max_accuracy bigint := public._setting_int('checkin_max_accuracy_m', 100);
  v_distance double precision;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'in_progress' or v_job.status = 'submitted' then
    return v_job.status;
  end if;
  if v_job.status <> 'funded' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if v_job.job_mode = 'offline' then
    if p_lat is null or p_lng is null or p_accuracy_m is null then
      raise exception 'JJ400 CHECKIN_REQUIRED' using errcode = 'P0001';
    end if;
    if p_accuracy_m > v_max_accuracy then
      raise exception 'JJ422 ACCURACY_TOO_LOW' using errcode = 'P0001';
    end if;

    select * into v_private from public.job_locations_private where job_id = p_job_id;
    if not found then
      raise exception 'JJ409 PRIVATE_LOCATION_MISSING' using errcode = 'P0001';
    end if;

    v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
    v_distance := st_distance(v_point, v_private.geom);
    if v_distance > v_radius then
      raise exception 'JJ422 OUT_OF_RANGE' using errcode = 'P0001';
    end if;

    if v_job.is_route then
      select s.id into v_stop
      from public.job_stops s
      where s.job_id = p_job_id and s.kind = 'pickup'
      order by s.seq
      limit 1;
    end if;

    insert into public.job_proofs (
      job_id, uploader_id, kind, checkin_geom, accuracy_m, stop_id
    ) values (
      p_job_id, v_uid, 'gps_checkin', v_point, p_accuracy_m, v_stop
    );
  end if;

  update public.micro_jobs
  set status = 'in_progress', started_at = now()
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_started',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'in_progress';
end;
$$;

-- submit_job: route jobs must include a destination proof.
create or replace function public.submit_job(
  p_job_id uuid,
  p_checklist jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_job public.micro_jobs%rowtype;
begin
  if v_uid is null then
    raise exception 'JJ401 UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_job from public.micro_jobs where id = p_job_id for update;
  if not found then
    raise exception 'JJ404 JOB_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_job.solver_id <> v_uid then
    raise exception 'JJ403 NOT_SOLVER' using errcode = 'P0001';
  end if;
  if v_job.status = 'submitted' then
    return 'submitted';
  end if;
  if v_job.status <> 'in_progress' then
    raise exception 'JJ409 INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_checklist is not null and exists (
    select 1
    from jsonb_array_elements(p_checklist) item
    where not coalesce((item->>'done')::boolean, false)
  ) then
    raise exception 'JJ422 CHECKLIST_INCOMPLETE' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.job_proofs
    where job_id = p_job_id and kind in ('photo','file')
  ) then
    raise exception 'JJ422 PROOF_REQUIRED' using errcode = 'P0001';
  end if;

  if v_job.is_route and not exists (
    select 1
    from public.job_proofs pr
    join public.job_stops s on s.id = pr.stop_id
    where pr.job_id = p_job_id
      and pr.kind in ('photo','file')
      and s.kind = 'destination'
  ) then
    raise exception 'JJ422 DESTINATION_PROOF_REQUIRED' using errcode = 'P0001';
  end if;

  update public.micro_jobs
  set status = 'submitted',
      submitted_at = now(),
      checklist_state = coalesce(p_checklist, checklist_state)
  where id = p_job_id;

  perform public._notify(
    v_job.requester_id,
    'job_submitted',
    jsonb_build_object('job_id', p_job_id, 'title', v_job.title)
  );

  return 'submitted';
end;
$$;
