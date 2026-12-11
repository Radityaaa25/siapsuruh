-- A solver may attach proof photos as soon as the job is claimed (funded), not
-- only after check-in. Broadens the insert policies for job_proofs and storage.

drop policy if exists proofs_insert_solver on public.job_proofs;
create policy proofs_insert_solver on public.job_proofs
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and j.solver_id = (select auth.uid())
        and j.status in ('funded','in_progress','submitted')
    )
  );

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute 'drop policy if exists jj_proofs_insert on storage.objects';
    execute $p$
      create policy jj_proofs_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'proofs'
        and exists (
          select 1 from public.micro_jobs j
          where j.id = (storage.foldername(name))[1]::uuid
            and j.solver_id = (select auth.uid())
            and j.status in ('funded','in_progress','submitted')
        )
      )
    $p$;
  end if;
end;
$$;
