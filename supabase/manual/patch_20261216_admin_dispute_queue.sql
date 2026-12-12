create index if not exists idx_disputes_open_cursor
  on public.disputes (created_at desc, id desc)
  where resolved_at is null;
