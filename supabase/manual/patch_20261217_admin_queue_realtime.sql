do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.disputes';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.reports';
    exception when duplicate_object then null;
    end;
    begin
      execute 'alter publication supabase_realtime add table public.job_reports';
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;
