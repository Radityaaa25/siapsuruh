-- Allow a party or bidder to send chat messages regardless of job status.
-- Rejected/normal offers return the job to 'open', where chatting was blocked.
-- Read access (messages_read) already grants the same people, so keep them in sync.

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
    )
  );
