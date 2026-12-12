# Siapsuruh

Marketplace _micro-job_ instan: requester menulis kebutuhan dengan bahasa sehari-hari, AI merapikannya jadi tugas terstruktur, solver terdekat mengambil, dana ditahan di escrow, lalu bukti pekerjaan ditinjau sebelum pencairan.

Monorepo berbasis **pnpm workspace + Turborepo**. Aplikasi utama (Next.js 16) memakai **Supabase** (Postgres + Auth + Realtime + Storage).

## Fitur utama

- **Posting + AI structuring** — deskripsi bebas dirapikan jadi judul, kategori, checklist, estimasi durasi, dan saran harga.
- **Feed offline/online** — tugas offline difilter radius (nearby), online tampil global.
- **Negosiasi** — tawaran harga (maks 3 putaran), terima/tolak dari chat.
- **Escrow & COD** — dana ditahan di escrow atau bayar tunai (COD, komisi jadi utang).
- **Limit kredit per akun** — fund/claim tanpa top-up; kekurangan jadi utang, dilunasi otomatis.
- **Check-in GPS + bukti** — foto bukti wajib sebelum submit; timer auto-release 24 jam.
- **Chat internal + notifikasi realtime**.
- **Sengketa** — 50/50 / release / refund oleh admin.
- **Poin & level** (Bronze/Silver/Gold).

## Struktur monorepo

| Path                    | Isi                                                                          |
| ----------------------- | ---------------------------------------------------------------------------- |
| `apps/web`              | Aplikasi utama (Next.js 16, App Router) — feed, tugas, chat, dompet, profil. |
| `apps/landing`          | Situs statis (landing, legal, waitlist), tanpa Supabase.                     |
| `apps/admin`            | Portal admin — **mock/noindex**, belum tersambung Supabase.                  |
| `packages/db`           | Skema, query, command, dan tipe Supabase (`@siapsuruh/db`).                  |
| `packages/ui`           | Komponen + style bersama (`@siapsuruh/ui`).                                  |
| `packages/ai`           | Pipeline AI (analisis deskripsi).                                            |
| `packages/validators`   | Skema validasi Zod bersama.                                                  |
| `packages/config`       | Konfigurasi bersama (TS, dsb).                                               |
| `scripts/sql-smoke.mjs` | Uji SQL end-to-end pakai PGlite.                                             |
| `supabase/`             | Migrasi, seed, dan skrip apply manual.                                       |

## Prasyarat

- Node.js >= 20 (dites di v26)
- pnpm 12 (`corepack enable`)
- (Opsional) Supabase CLI + Docker untuk dev DB lokal

## Setup cepat

```bash
pnpm install

# siapkan env aplikasi web
cp apps/web/.env.example apps/web/.env.local
# isi NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (dan secret server-only)

pnpm dev:web        # http://localhost:3000
# pnpm dev:landing  # situs statis
# pnpm dev:admin    # portal admin
```

Tanpa env Supabase, `apps/web` berjalan dalam **mode demo** (state lokal, tanpa backend). Mode situs diatur lewat `APP_MODE`: `demo` = pembayaran Midtrans sandbox + eKYC mock; `production` = fail closed (menolak endpoint mock/webhook tanpa secret).

## Variabel lingkungan

Lihat `apps/web/.env.example`. Ringkas:

- **Browser (publik):** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- **Server-only (rahasia):** `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, `MIDTRANS_SERVER_KEY`, `TURNSTILE_SECRET_KEY`, `VAPID_PRIVATE_KEY`, `IDENTITY_API_KEY`, `IDENTITY_WEBHOOK_SECRET`.
- **Mode & pembayaran:** `APP_MODE` (`demo` default / `production`), `MIDTRANS_ENV` (`sandbox`/`production`).
- **eKYC:** `IDENTITY_MODE` (`mock` default), `IDENTITY_PROVIDER`, `IDENTITY_API_URL`, `IDENTITY_API_KEY`, `IDENTITY_WEBHOOK_SECRET`. Mode `mock` menjalankan alur verifikasi end-to-end tanpa vendor.
- **Opsional:** `UPSTASH_REDIS_REST_*` (rate limit lintas-instance).

> Jangan pernah menaruh variable server-only di prefix `NEXT_PUBLIC_`.

## Database & migrasi

Migrasi ada di `supabase/migrations` (urut nama). Ada juga salinan apply manual di `supabase/manual/`.

```bash
supabase link --project-ref <ref>
supabase db push            # jalankan semua migrasi
# atau
pnpm db:reset               # reset + migrasi + seed (lokal)
psql "<conn>" -f supabase/seed.sql
```

- `supabase/manual/siapsuruh_apply.sql` — skrip apply lengkap untuk SQL Editor, di-_generate_ dari semua migrasi + seed. Regenerate dengan `pnpm db:bundle` (jangan diedit tangan).

## Perintah berguna

```bash
pnpm dev            # semua app (turbo)
pnpm dev:web        # hanya web
pnpm build          # build semua
pnpm lint           # Biome check
pnpm lint:fix       # Biome auto-fix
pnpm typecheck      # tsc semua paket
pnpm test:sql       # uji migrasi + RLS + RPC (PGlite)
```

## Pengujian

`pnpm test:sql` menjalankan seluruh migrasi di PGlite lalu memverifikasi RLS, RPC uang (escrow/COD/kredit), visibilitas feed, dan chat. Jalankan ini bersama `pnpm lint` & `pnpm typecheck` sebelum commit.

## Deploy

Panduan lengkap: [`DEPLOY.md`](./DEPLOY.md) (Supabase production, Google OAuth, SMTP, Midtrans, Vercel).

## Catatan keamanan

- Uang dalam `bigint` rupiah; data privat (lokasi persis, akun) dipisah dari data publik dan dilindungi RLS.
- `wallet_transactions` dan `admin_audit_log` bersifat _append-only_ (trigger larang update/delete).
- Fungsi `security definer` wajib di-`revoke`/`grant` eksplisit (jangan biarkan default `PUBLIC EXECUTE`).
- Lokasi persis hanya terbuka untuk requester dan solver setelah status `funded`.

## Roadmap

Pengembangan dilakukan per-fase di branch terpisah.

- [x] Alur end-to-end dasar (post → AI → publish → offer/claim → escrow/COD → check-in → bukti → review → selesai → sengketa).
- [x] Negosiasi + chat + notifikasi realtime + limit kredit per akun.
- [x] Hardening keamanan (revoke fungsi uang, rate limit, validasi input).
- [x] Perbaikan lifecycle core (identitas party, aksi async/rollback, guard status).
- [x] Dua lokasi (pickup + tujuan), bukti di tiap titik, alamat lengkap + link Google Maps.
- [x] Foto di chat.
- [x] Optimasi performa (realtime berfilter, pagination feed).
- [x] Fitur profil.
- [x] Keamanan fisik (lapor/blokir, tombol SOS + bagikan lokasi).
- [x] Verifikasi kepercayaan (email/phone/identitas) + badge jujur.
- [x] Integrasi eKYC (mode mock end-to-end; siap vendor via env).
