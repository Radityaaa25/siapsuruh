-- Publish the tables the client subscribes to for live chat, notifications and
-- job/offer status. Guarded so it also applies to plain Postgres (pglite).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.notifications';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.job_messages';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.job_offers';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.micro_jobs';
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;
