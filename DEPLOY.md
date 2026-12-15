# Panduan Deploy Siapsuruh

Dokumen ini berisi semua yang **wajib disiapkan** sebelum dan saat deploy ke production.
Jangan pernah commit nilai secret (lihat bagian Keamanan). Isi placeholder `<...>` dengan nilai asli.

---

## 1. Checklist Singkat

- [ ] Akun Supabase (project production, bukan cuma lokal)
- [ ] Schema + migration + seed sudah dijalankan di project production
- [ ] Environment variables terisi di hosting
- [ ] Auth → URL Configuration (Site URL + Redirect URLs) diisi domain production
- [ ] Google OAuth Client ID/Secret dibuat di Google Cloud Console
- [ ] Provider Google diaktifkan di Supabase Auth
- [ ] Custom SMTP dikonfigurasi (biar email konfirmasi / magic link / reset kekirim)
- [ ] Build & deploy sukses
- [ ] Landing + admin ter-deploy (3 project Vercel, bagian 5a)
- [ ] Redirect URL admin (`https://<admin-domain>/auth/callback`) ditambahkan di Supabase
- [ ] Smoke test login (email/password, Google, magic link)

---

## 2. Environment Variables

Ambil dari **Supabase Dashboard → Project Settings → API** (dan Google Cloud untuk OAuth).

| Variable                               | Dipakai di  | Public?   | Keterangan                                                                                                |
| -------------------------------------- | ----------- | --------- | --------------------------------------------------------------------------------------------------------- |
| `APP_MODE`                             | server only | **TIDAK** | `demo` (sandbox + eKYC mock) / `production` (fail closed). Bukan `NODE_ENV` — Vercel selalu `production`. |
| `NEXT_PUBLIC_SUPABASE_URL`             | web, admin  | Ya        | `https://<project-ref>.supabase.co`                                                                       |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | web, admin  | Ya        | Publishable / anon key                                                                                    |
| `SUPABASE_SECRET_KEY`                  | server only | **TIDAK** | Service role / secret key. Server only.                                                                   |
| `GROQ_API_KEY`                         | server only | **TIDAK** | Untuk fitur AI                                                                                            |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`      | web         | Ya        | Client key Midtrans (sesuai environment).                                                                 |
| `MIDTRANS_SERVER_KEY`                  | server only | **TIDAK** | Server key Midtrans (rahasia).                                                                            |
| `MIDTRANS_ENV`                         | server only | **TIDAK** | `sandbox` atau `production`. Tidak boleh beda environment dengan key di atas (salah → 401).               |
| `IDENTITY_MODE`                        | server only | **TIDAK** | `mock` (demo) atau `vendor`.                                                                              |
| `IDENTITY_PROVIDER`                    | server only | **TIDAK** | Nama adapter vendor (mis. `mock`).                                                                        |
| `IDENTITY_API_URL`                     | server only | **TIDAK** | Endpoint vendor eKYC.                                                                                     |
| `IDENTITY_API_KEY`                     | server only | **TIDAK** | Kunci vendor eKYC.                                                                                        |
| `IDENTITY_WEBHOOK_SECRET`              | server only | **TIDAK** | Wajib saat production; webhook eKYC ditolak tanpa ini. Random 32-byte hex.                                |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | web         | Ya        | Opsional, anti-bot                                                                                        |
| `TURNSTILE_SECRET_KEY`                 | server only | **TIDAK** | Opsional                                                                                                  |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`         | web         | Ya        | Opsional, push notif                                                                                      |
| `VAPID_PRIVATE_KEY`                    | server only | **TIDAK** | Opsional                                                                                                  |
| `UPSTASH_REDIS_REST_URL`               | server only | Ya (URL)  | Opsional, rate limit lintas-instance                                                                      |
| `UPSTASH_REDIS_REST_TOKEN`             | server only | **TIDAK** | Opsional                                                                                                  |

> `APP_MODE=demo` = pembayaran Midtrans sandbox (tanpa uang asli) + eKYC mock. Untuk uang asli, set `APP_MODE=production`, `MIDTRANS_ENV=production`, dan key Midtrans production. Saat `production`, endpoint eKYC mock dan webhook tanpa secret akan ditolak.

Template sudah ada di `apps/web/.env.example` dan `apps/admin/.env.example`.

> Di Vercel: **Project Settings → Environment Variables**. Centang semua environment (Production + Preview + Development) sesuai kebutuhan. Variable tanpa prefix `NEXT_PUBLIC_` **tidak akan** terbaca di browser — itu memang disengaja.

---

## 3. Setup Supabase untuk Production

### 3a. Jalankan schema & seed

> **Penting:** aktifkan ekstensi **PostGIS** dan **pg_cron** di project Supabase
> (Dashboard → **Database → Extensions**) **sebelum** menjalankan migrasi. Migrasi
> pertama akan gagal kalau ekstensi ini belum aktif.

Kalau project production belum punya tabel:

```bash
supabase link --project-ref <project-ref>
supabase db push          # jalankan semua migration
```

Seed data (kategori, app_settings) jalankan lewat SQL editor atau:

```bash
psql "<connection-string>" -f supabase/seed.sql
```

### 3b. URL Configuration (WAJIB)

Dashboard Supabase → **Authentication → URL Configuration**:

- **Site URL**: `https://domain-lo.com`
- **Redirect URLs** (tambahkan satu per baris):
  - `https://domain-lo.com/auth/callback`
  - `http://localhost:3000/auth/callback` (buat dev)
  - `https://preview-*.vercel.app/auth/callback` (kalau pakai preview deploy)

Kalau ini salah, login Google / magic link bakal balik ke localhost atau error redirect.

### 3c. Custom SMTP (WAJIB buat production)

Email default Supabase dibatasi (~2/jam) dan sering gak sampai. Pakai SMTP gratis:

- **Resend** (free ~100 email/hari), atau **Brevo** (free ~300/hari).
- Dashboard Supabase → **Authentication → Emails → SMTP Settings** → isi host, port, user, password, sender email/name.
- Set `Sender email` ke domain yang udah diverifikasi di provider SMTP.

### 3d. Aktifkan provider Google

Dashboard Supabase → **Authentication → Providers → Google**:

- Enable.
- Tempel **Client ID** & **Client Secret** dari Google (langkah 4).
- Copy **Callback URL** yang ditampilkan (bentuknya `https://<project-ref>.supabase.co/auth/v1/callback`) — dipakai di Google Console.

---

## 4. Setup Google OAuth (manual, di Google Cloud Console)

1. Buka https://console.cloud.google.com → login pakai akun Google lo.
2. **Create Project** → kasih nama mis. `Siapsuruh`.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - Isi App name `Siapsuruh`, user support email, developer contact email.
   - Scopes: tambahkan `email`, `profile`, `openid` (non-sensitive, gak perlu verifikasi).
   - **Test users**: tambahkan email Google lo (dan email tester lain) selama app masih mode Testing.
   - Publishing status boleh tetap **Testing** dulu (cukup <100 user), nanti bisa **Publish**.
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Name: `Siapsuruh Web`.
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `https://domain-lo.com`
   - **Authorized redirect URIs** (PENTING — ini callback Supabase, bukan callback app):
     - `https://<project-ref>.supabase.co/auth/v1/callback`
   - Create → catat **Client ID** dan **Client Secret**.
5. Tempel Client ID/Secret tadi ke Supabase (langkah 3d).

> Catatan: `https://domain-lo.com/auth/callback` itu redirect milik app dan diurus lewat Supabase Redirect URLs (langkah 3b). Yang di Google Console cukup callback Supabase `.../auth/v1/callback`.

---

## 5. Deploy (contoh Vercel, monorepo pnpm)

1. Push repo ke GitHub/GitLab.
2. Vercel → **Add New Project** → import repo.
3. **Root Directory**: `apps/web` (atau `apps/admin` untuk app admin).
4. Framework: Next.js (auto). Install command biarkan default (`pnpm install` di root workspace).
5. Tambahkan semua Environment Variables (bagian 2).
6. **Deploy**.
7. Setelah dapat domain, balik ke langkah **3b** dan **4** dan ganti `domain-lo.com` dengan domain asli Vercel (termasuk preview URL kalau perlu).
8. Redeploy kalau env berubah (env baru kebaca setelah redeploy).

Alternatif hosting lain (Netlify, VPS, Docker): pastikan Node ≥ 20, jalankan `pnpm install && pnpm --filter @siapsuruh/web build` lalu `pnpm --filter @siapsuruh/web start`. Gak ada ketergantungan khusus Vercel.

### 5a. Tiga project Vercel (web + admin + landing)

Repo ini monorepo pnpm. Bikin **3 project** Vercel terpisah, masing-masing dengan Root Directory berbeda:

| Project | Root Directory | Rutin  | Environment Variables (Production)                                                                                                   |
| ------- | -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| web     | `apps/web`     | semua  | seluruh var bagian 2 (termasuk server-only)                                                                                          |
| admin   | `apps/admin`   | panel  | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, opsional `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| landing | `apps/landing` | publik | `NEXT_PUBLIC_APP_URL` (**wajib** — build digagalkan kalau kosong, lihat `apps/landing/src/lib/url.ts`)                               |

Catatan:

- Set **Node.js Version** project ke **20.x** (repo pakai `.nvmrc` 20.9).
- Biarkan Install Command default (`pnpm install` dari root workspace) & Build Command default (`next build`).
- Kunci sukses build landing = `NEXT_PUBLIC_APP_URL` terisi (URL app web, mis. `https://app.domain-lo.com`).
- Admin tidak ditautkan dari landing/web (sengaja, `X-Robots-Tag: noindex`). Akses lewat domain terpisah + MFA aal2.
- Setelah mengubah env, **redeploy** (env baru kebaca setelah build ulang).

### 5b. Supabase Auth Redirect URLs (web + admin)

Supabase Dashboard → **Authentication → URL Configuration → Redirect URLs**, tambahkan satu per baris:

- `https://<web-domain>/auth/callback`
- `https://<admin-domain>/auth/callback`
- `http://localhost:3000/auth/callback`
- `http://localhost:3001/auth/callback`

`apps/admin/src/app/auth/callback/route.ts` menangani callback admin — tanpa entry `<admin-domain>` di atas, login Google/magic link admin gagal balik.

### 5c. Login admin & MFA (aal2)

Admin mewajibkan TOTP (aal2) — lihat `apps/admin/src/lib/auth/require-admin.ts`. Alur: password → enroll TOTP (QR + secret) atau verify. Kode enroll **berganti setiap reload** form; kalau authenticator menyimpan secret lama → verify "invalid". Kalau tersangkut, reset factor lalu enroll ulang (lihat `apps/web/.env.local` untuk service key):

```bash
# lihat factor MFA tiap admin
node /tmp/opencode/admin-mfa.mjs list
# hapus factor (agar login berikutnya enroll QR+secret baru)
node /tmp/opencode/admin-mfa.mjs reset <email-admin>
# generate kode dari secret yang tampil di form enroll (isi cepat sblm kedaluwarsa)
node /tmp/opencode/totp.mjs <SECRET> --once
```

---

## 6. Verifikasi Setelah Deploy

- [ ] Buka `https://domain-lo.com` → redirect ke `/masuk` kalau belum login.
- [ ] Login email/password berhasil → masuk `/beranda`.
- [ ] Tombol **Lanjutkan dengan Google** membuka popup/redirect Google lalu balik ke `/beranda`.
- [ ] Magic link & reset password benar-benar masuk ke inbox (cek juga spam).
- [ ] Refresh halaman setelah login tetap login (cookie session aman).
- [ ] Logout → `/masuk` lagi (belum ada tombol logout eksplisit; bisa tambah nanti).
- [ ] Tidak ada error di console browser & log server.
- [ ] Landing (`https://domain-lo.com`) → 200, tombol **Masuk** mengarah ke URL app web (bukan localhost).
- [ ] Admin (`https://admin.domain-lo.com`) → halaman login; login password + TOTP verify → masuk panel.

---

## 7. Biaya

- **Supabase Free**: cukup buat mulai. Project **di-pause setelah ~1 minggu tanpa aktivitas**, email default terbatas. Pro ~**$25/bln** kalau butuh no-pause + backup + resource besar.
- **Google OAuth**: **gratis**. Verifikasi hanya perlu kalau minta scope sensitif/menuju publik besar; untuk `email`/`profile` + mode Testing cukup.
- **Vercel**: Free cukup untuk mulai (hobby). Pro kalau butuh domain/tim/limit lebih.
- **SMTP (Resend/Brevo)**: ada tier gratis.

---

## 8. Troubleshooting Login

| Gejala                                        | Penyebab umum                               | Solusi                                                                                      |
| --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Google: "provider is not enabled"             | Provider Google belum aktif                 | Aktifkan di Supabase → Providers → Google                                                   |
| Google redirect error `redirect_uri_mismatch` | Redirect URI di Google salah                | Pastikan ada `https://<project-ref>.supabase.co/auth/v1/callback`                           |
| Balik ke localhost setelah login              | Site URL / Redirect URLs salah              | Perbaiki Auth → URL Configuration                                                           |
| Magic link / email konfirmasi gak datang      | SMTP default kena limit                     | Pasang custom SMTP (langkah 3c)                                                             |
| Email/password gagal                          | Password salah / email belum konfirmasi     | Reset password, cek status confirmed                                                        |
| Login sukses tapi balik ke `/masuk`           | Cookie/session tidak kebaca                 | Cek env `NEXT_PUBLIC_*` di hosting, redeploy                                                |
| Admin: kode MFA selalu "invalid"              | Secret enroll stale (QR lama) / jam meleset | Reload form → secret baru → isi cepat; atau `admin-mfa.mjs reset <email>` lalu enroll ulang |
| Admin: balik ke `/login?error=access`         | Akun belum punya baris `admin_roles`        | Tambah row `admin_roles` (role `admin`) untuk user tersebut                                 |
| Admin: balik ke `/unauthorized`               | `is_admin()` false                          | Pastikan row `admin_roles` benar & migration RLS terpasang                                  |

---

## 9. Keamanan (WAJIB)

- **Jangan commit** `.env.local`, secret key, service role key, atau token apa pun.
- `SUPABASE_SECRET_KEY` hanya boleh dipakai di server (API routes / server actions). Jangan pernah dikirim ke client.
- Rotate secret kalau tidak sengaja terekspos (Supabase → API → Rotate).
- Pastikan RLS aktif di semua tabel (sudah ada di migration `20261206000200_rls.sql`).
- Aktifkan HTTPS (otomatis di Vercel) dan isi domain production di Supabase.

### 9a. Keamanan Auth Berlapis

Yang sudah diterapkan di kode:

- **Open redirect dicegah** — parameter `next` hanya boleh path internal (`safeNextPath`), menolak `//evil.com` dan URL absolut.
- **Session dicek di server** — `proxy.ts` memvalidasi `getUser()` untuk semua route aplikasi, bukan sekadar cek cookie.
- **Security headers** — `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`, HSTS. Dipasang di `apps/web`, `apps/landing`, dan `apps/admin` (`next.config.ts`). Admin juga memakai `X-Robots-Tag: noindex`.
- **Anti-enumerasi akun** — magic link & reset password selalu membalas pesan generik ("kalau email terdaftar…").
- **Magic link tidak auto-signup** — `shouldCreateUser: false`; akun baru hanya lewat form Daftar.
- **Rate limit & CAPTCHA** — didukung via Supabase. Frontend otomatis menampilkan Turnstile **jika** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` diisi.
- **Secret key tidak pernah ke client** — hanya dipakai di API route server.

Yang harus diaktifkan manual saat production:

1. **Aktifkan CAPTCHA di Supabase**: Authentication → Attack Protection → CAPTCHA → pilih **Cloudflare Turnstile**, isi secret key Turnstile.
2. Isi `NEXT_PUBLIC_TURNSTILE_SITE_KEY` di hosting (site key, publik) dan `TURNSTILE_SECRET_KEY` di Supabase.
3. Biarkan **rate limits** default Supabase auth aktif (Authentication → Rate Limits).
4. Ganti/gunakan password manager; dorong pengguna pakai kata sandi unik.
