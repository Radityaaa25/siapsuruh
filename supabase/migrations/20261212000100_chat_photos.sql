-- Fase 4: photos in job chat.
-- job_messages.image_path already exists; add a private chat bucket with
-- party-scoped access.

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('chat', 'chat', false, 8388608, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists jj_chat_read on storage.objects';
    execute $policy$
      create policy jj_chat_read on storage.objects
      for select to authenticated
      using (
        bucket_id = 'chat'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;

    execute 'drop policy if exists jj_chat_insert on storage.objects';
    execute $policy$
      create policy jj_chat_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'chat'
        and public.is_job_party((storage.foldername(name))[1]::uuid)
      )
    $policy$;
  end if;
end;
$$;
