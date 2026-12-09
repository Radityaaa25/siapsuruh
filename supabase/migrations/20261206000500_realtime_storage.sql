-- Siapsuruh v3.0 — Realtime channel and Storage policies.
-- Guarded so the migration also applies to a plain Postgres instance.

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'drop policy if exists jj_realtime_read on realtime.messages';
    execute $policy$
      create policy jj_realtime_read on realtime.messages
      for select to authenticated
      using (
        realtime.topic() = 'jobs:online'
        or realtime.topic() like 'jobs:cell:%'
        or realtime.topic() = 'user:' || (select auth.uid())::text
        or (
          realtime.topic() like 'job:%:chat'
          and public.is_job_party(
            nullif(split_part(realtime.topic(), ':', 2), '')::uuid
          )
        )
      )
    $policy$;

    execute 'drop policy if exists jj_realtime_write on realtime.messages';
    execute $policy$
      create policy jj_realtime_write on realtime.messages
      for insert to authenticated
      with check (
        realtime.topic() = 'jobs:online'
        or realtime.topic() like 'jobs:cell:%'
        or realtime.topic() = 'user:' || (select auth.uid())::text
        or (
          realtime.topic() like 'job:%:chat'
          and public.is_job_party(
            nullif(split_part(realtime.topic(), ':', 2), '')::uuid
          )
        )
      )
    $policy$;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'proofs', 'proofs', false, 26214400,
      array['image/jpeg','image/png','image/webp','application/pdf','application/zip',
            'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'video/mp4','text/plain']
    )
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

    insert into storage.buckets (id, name, public)
    values ('avatars', 'avatars', true)
    on conflict (id) do update set public = true;

    execute 'drop policy if exists jj_proofs_read on storage.objects';
    execute $policy$
      create policy jj_proofs_read on storage.objects
      for select to authenticated
      using (
        bucket_id = 'proofs'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;

    execute 'drop policy if exists jj_proofs_insert on storage.objects';
    execute $policy$
      create policy jj_proofs_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'proofs'
        and exists (
          select 1 from public.micro_jobs j
          where j.id = (storage.foldername(name))[1]::uuid
            and j.solver_id = (select auth.uid())
            and j.status in ('in_progress','submitted')
        )
      )
    $policy$;

    execute 'drop policy if exists jj_avatars_read on storage.objects';
    execute $policy$
      create policy jj_avatars_read on storage.objects
      for select to public
      using (bucket_id = 'avatars')
    $policy$;

    execute 'drop policy if exists jj_avatars_insert on storage.objects';
    execute $policy$
      create policy jj_avatars_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
    $policy$;
  end if;
end;
$$;
