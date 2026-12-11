-- Let a bidder (and the requester) chat during negotiation, before the job is
-- funded. Previously messages were only allowed once the job was funded, so a
-- solver who had just sent an offer hit a row-level security error.

drop policy if exists messages_read on public.job_messages;
create policy messages_read on public.job_messages
  for select to authenticated
  using (public.is_job_party(job_id) or public.is_job_bidder(job_id));

drop policy if exists messages_insert_party on public.job_messages;
create policy messages_insert_party on public.job_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.micro_jobs j
      where j.id = job_id
        and (
          j.requester_id = (select auth.uid())
          or j.solver_id = (select auth.uid())
          or public.is_job_bidder(j.id)
        )
        and j.status in ('open','negotiating','funded','in_progress','submitted','disputed')
    )
  );
