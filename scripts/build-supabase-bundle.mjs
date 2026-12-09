import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "supabase", "migrations");
const seedPath = join(root, "supabase", "seed.sql");
const outPath = join(root, "supabase", "manual", "siapsuruh_apply.sql");

const extensions = `do $$
begin
  execute 'create extension if not exists pgcrypto';
exception when others then
  raise notice 'pgcrypto tidak aktif: %', sqlerrm;
end $$;

do $$
begin
  execute 'create extension if not exists postgis';
exception when others then
  raise notice 'postgis tidak aktif, aktifkan lewat Dashboard > Database > Extensions: %', sqlerrm;
end $$;

do $$
begin
  execute 'create extension if not exists pg_cron';
exception when others then
  raise notice 'pg_cron tidak aktif, aktifkan lewat Dashboard > Database > Extensions: %', sqlerrm;
end $$;
`;

const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => {
    const sql = readFileSync(join(migrationsDir, name), "utf8");
    return `-- ============================================================================\n-- ${name}\n-- ============================================================================\n${sql.trim()}\n`;
  })
  .join("\n");

const stripped = migrations.replace(
  /^create extension if not exists (pgcrypto|postgis|pg_cron);\s*$/gm,
  "",
);

const seed = readFileSync(seedPath, "utf8").trim();

const header = `-- ============================================================================
-- Siapsuruh — paket SQL manual untuk Supabase SQL Editor
-- Dibuat otomatis oleh scripts/build-supabase-bundle.mjs. Jangan diedit tangan.
--
-- Cara pakai:
--   1. Aktifkan extension PostGIS dan pg_cron di Dashboard > Database > Extensions.
--   2. Buka SQL Editor, tempel seluruh isi file ini, lalu Run sekali.
--   3. Daftarkan akun lewat aplikasi, lalu jadikan admin dengan blok di bagian akhir.
--
-- Paket ini idempoten untuk tabel/fungsi, tetapi policy dan trigger diasumsikan
-- dijalankan pada project baru. Jalankan sekali saja.
-- ============================================================================

begin;
`;

const footer = `
commit;

-- ============================================================================
-- Bootstrap admin (jalankan terpisah SETELAH akun admin mendaftar lewat app):
--
-- insert into public.admin_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'admin@example.com'
-- on conflict (user_id) do update set role = excluded.role;
--
-- MFA aal2 tetap harus didaftarkan dari Dashboard > Authentication > Users.
-- ============================================================================
`;

const bundle = `${header}\n${extensions}\n${stripped}\n${seed}\n${footer}`;

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, bundle, "utf8");

console.log(`Wrote ${outPath} (${bundle.length} bytes)`);
