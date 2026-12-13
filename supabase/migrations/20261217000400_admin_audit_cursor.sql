create index if not exists idx_admin_audit_cursor
  on public.admin_audit_log (created_at desc, id desc);
