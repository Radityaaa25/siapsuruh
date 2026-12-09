-- Siapsuruh v3.0 reference seed.
-- No demo accounts are inserted here: create users through Supabase Auth so
-- the on_auth_user_created trigger can provision their profile and account.

insert into public.job_categories (slug, label, mode_hint, price_floor_idr) values
  ('angkut-barang', 'Angkat Barang', 'offline', 20000),
  ('antri-belanja', 'Antri & Belanja', 'offline', 15000),
  ('desain', 'Desain', 'online', 30000),
  ('kebersihan', 'Kebersihan', 'offline', 20000),
  ('perbaikan', 'Perbaikan', 'offline', 25000),
  ('kurir', 'Kurir', 'offline', 15000),
  ('lainnya', 'Lainnya', 'both', 15000)
on conflict (slug) do update
set label = excluded.label,
    mode_hint = excluded.mode_hint,
    price_floor_idr = excluded.price_floor_idr;

insert into public.app_settings (key, value) values
  ('platform_fee_pct', '0'::jsonb),
  ('topup_daily_cap_idr', '500000'::jsonb),
  ('checkin_radius_m', '150'::jsonb),
  ('checkin_max_accuracy_m', '100'::jsonb),
  ('kill_claims', 'false'::jsonb),
  ('kill_withdraw', 'false'::jsonb),
  ('kill_ai', 'false'::jsonb),
  ('point_value_idr', '10'::jsonb),
  ('min_redeem_points', '500'::jsonb),
  ('auto_release_hours', '24'::jsonb),
  ('min_withdrawal_idr', '25000'::jsonb),
  ('max_active_jobs_per_solver', '2'::jsonb)
on conflict (key) do update
set value = excluded.value,
    updated_at = now();

-- Promote an existing account to admin after it has signed up:
-- insert into public.admin_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'admin@example.com'
-- on conflict (user_id) do update set role = excluded.role;
