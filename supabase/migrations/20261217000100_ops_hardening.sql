-- Fase 3 (ops/keamanan): tutup celah sisa audit.
-- 1) `_setting_bool`/`_setting_int` jangan anon-callable (internal saja).
-- 2) Bucket `proofs` hanya menerima gambar (selaras dengan app).
-- 3) Batalkan pembayaran pending yang kedaluwarsa lewat cron.

-- 1) Internal setting helpers: cabut akses publik/anon.
revoke all on function public._setting_bool(text, boolean) from public, anon;
revoke all on function public._setting_int(text, bigint) from public, anon;
grant execute on function public._setting_bool(text, boolean) to authenticated;
grant execute on function public._setting_int(text, bigint) to authenticated;

-- 2) proofs: persempit mime allow-list ke gambar.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
    set allowed_mime_types = array['image/jpeg','image/png','image/webp']
    where id = 'proofs';
  end if;
end;
$$;

-- 3) Auto-expire pembayaran pending yang lewat batas waktu.
create or replace function public.expire_stale_payments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec record;
  v_count integer := 0;
begin
  for v_rec in
    select order_id from public.payments
    where status = 'pending' and expires_at < now()
    for update skip locked
  loop
    perform public.internal_mark_payment_failed(
      v_rec.order_id,
      'expire',
      jsonb_build_object('source', 'cron')
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_stale_payments() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('jj-expire-payments', '*/5 * * * *', 'select public.expire_stale_payments();');
  end if;
end;
$$;
