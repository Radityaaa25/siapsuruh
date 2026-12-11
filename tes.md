# Testing End-to-End Siapsuruh

Alur uji lengkap dari login sampai tugas selesai, memakai **2 akun**:

- **Akun A = Requester** (yang posting tugas)
- **Akun B = Solver** (yang mengerjakan)

Buka di **2 jendela berbeda** (mis. Chrome normal untuk A, Incognito untuk B) agar chat & notifikasi realtime kelihatan.

> Prasyarat: `pnpm dev:web` jalan, buka `http://localhost:3000`, dan 5 migration terbaru sudah di-apply ke DB. (Mode demo juga bisa, tapi realtime/DB tidak diuji.)

Legenda tiap langkah: **[A]** = lakukan di akun Requester, **[B]** = akun Solver, **[A/B]** = keduanya.

---

## Bagian 1 — Login

1. [ ] **[A]** Buka `/masuk` → login Akun A. Harapan: masuk ke `/beranda`.
2. [ ] **[B]** Buka `/masuk` → login Akun B. Harapan: masuk ke `/beranda`.
3. [ ] **[A/B]** Kalau muncul `/onboarding`, klik **Lewati** dulu.

---

## Bagian 2 — Requester posting tugas (dengan rute 2 lokasi)

4. [ ] **[A]** Buka `/tugas/baru`.
5. [ ] **[A]** Tulis deskripsi, mis: _"Antar dokumen dari Jl. Juanda 1 ke Jl. Dipati Ukur 2, sekalian mampir beli materai."_
6. [ ] **[A]** (Opsional) tambah foto → lanjut. Harapan: halaman **Pratinjau Tugas AI** memuat judul + checklist usulan.
7. [ ] **[A]** Centang **Rute dua lokasi**.
8. [ ] **[A]** Set **Titik jemput** (pakai lokasi saat ini) → isi **Alamat lengkap** (≥ 8 karakter).
9. [ ] **[A]** Set **Titik tujuan** → isi **Alamat lengkap**.
   - Harapan: muncul **jarak rute** + saran tambahan transport.
10. [ ] **[A]** Klik **Tambahkan saran ke harga** (opsional). Set harga final (mis. Rp 30.000, kelipatan 1.000).
11. [ ] **[A]** Metode bayar: pilih **Escrow**. Klik **Publish**.
    - Harapan: masuk ke `/tugas/<id>` status **Dibuka**, ada kartu **Rute tugas** + tombol **Maps** per titik.

Catat `id` tugas ini untuk langkah berikutnya.

---

## Bagian 3 — Solver lihat feed & menawar

12. [ ] **[B]** Buka `/beranda`. Harapan: tugas A muncul di daftar terdekat (atur radius/lokasi bila perlu).
13. [ ] **[B]** Buka tugas A → klik **Tawar** (`/tugas/<id>/tawar`).
14. [ ] **[B]** Kirim tawaran (mis. Rp 28.000) + pesan singkat.
15. [ ] **[A]** Tunggu beberapa detik. Harapan: notifikasi tawaran baru muncul (belum perlu refresh). Buka `/notifikasi`.
16. [ ] **[A]** Buka `/tugas/<id>/chat`. Harapan: kartu tawaran muncul di atas chat.

---

## Bagian 4 — Chat, foto, dan kesepakatan

17. [ ] **[A]** Kirim pesan teks di chat. Harapan: muncul di sisi A.
18. [ ] **[B]** Refresh ringan / tunggu. Harapan: pesan A muncul; balas pesan.
19. [ ] **[B]** Klik ikon **kamera** di composer → pilih foto → kirim.
    - Harapan: foto tampil sebagai gambar di bubble. Refresh → foto tetap ada.
20. [ ] **[A]** Klik **Terima** pada kartu tawaran.
    - Harapan: status tugas → **Didanai** (escrow terkunci). Saldo A berkurang.
21. [ ] **[A]** Cek `/dompet`. Harapan: ada entri **Dana ditahan** sebesar harga.

---

## Bagian 5 — Solver check-in & kerjakan

22. [ ] **[B]** Buka `/tugas/<id>`. Klik **Check-in** (atau langsung `/tugas/<id>/checkin`).
    - Harapan: kartu **Keamanan tugas** muncul (tombol **Panggil 110** + **Bagikan lokasi**).
23. [ ] **[B]** Klik **Bagikan lokasi**. Harapan: dialog share / info lokasi tersalin.
24. [ ] **[B]** Lakukan **Check-in** (izinkan GPS).
    - Harapan sukses bila dalam radius. Bila jauh → error `OUT_OF_RANGE` (lihat Troubleshooting).
    - Harapan status tugas → **Dikerjakan**.
25. [ ] **[B]** Buka `/tugas/<id>/kerjakan`. Centang **semua checklist**.
26. [ ] **[B]** Unggah **Foto bukti pekerjaan** (min 1).
27. [ ] **[B]** Karena ini tugas rute: unggah juga **Foto saat tiba di tujuan** (wajib).
    - Harapan: tombol kirim baru aktif setelah semua + bukti tujuan ada.
28. [ ] **[B]** Coba klik kirim sebelum bukti tujuan → ditolak `DESTINATION_PROOF_REQUIRED`.
29. [ ] **[B]** Setelah lengkap, klik **Kirim**. Harapan: status → **Dikirim**.

---

## Bagian 6 — Requester tinjau & selesaikan

30. [ ] **[A]** Buka `/tugas/<id>/tinjau`. Harapan: bukti terlihat.
31. [ ] **[A]** Uji revisi 1x: klik **Minta revisi** + tulis catatan → kirim.
    - Harapan status kembali **Dikerjakan**; B bisa kirim ulang.
32. [ ] **[B]** Kerjakan lagi → **Kirim** ulang. Harapan: status **Dikirim** (revisi hanya 1x).
33. [ ] **[A]** Buka `tinjau` → klik **Konfirmasi & cairkan**.
    - Harapan: status → **Selesai**; dana pindah ke saldo B.
34. [ ] **[B]** Cek `/dompet`. Harapan: entri **Pencairan tugas** masuk.

---

## Bagian 7 — Review & reputasi

35. [ ] **[A]** Buka `/tugas/<id>/selesai` → beri **rating + komentar**.
36. [ ] **[B]** Juga beri rating untuk A (bila tersedia).
37. [ ] **[B]** Buka `/profil`. Harapan: **Ulasan terbaru** menampilkan ulasan dari A, rating/level ikut update.

---

## Bagian 8 — Verifikasi identitas (mock)

38. [ ] **[B]** `/profil` → kartu **Verifikasi & kepercayaan** → baris **Identitas (KTP)** → klik **Mulai**.
39. [ ] **[B]** Di `/profil/verifikasi?session=...` → klik **Selesaikan verifikasi**.
40. [ ] **[B]** Kembali ke `/profil`. Harapan: status identitas **Terverifikasi** + badge profil **Terverifikasi**.

---

## Bagian 9 — Keamanan: lapor & blokir

41. [ ] **[B]** Buka `/tugas/<id>/chat` → klik ikon **bendera**.
42. [ ] **[B]** Pilih alasan → **Kirim laporan**. Harapan: toast sukses.
43. [ ] **[B]** Klik **Blokir** A. Harapan: toast sukses.
44. [ ] **[B]** Coba ambil tugas A berikutnya → ditolak `BLOCKED`.
45. [ ] **[B]** Buka blokir lagi (buka dialog lapor → **Buka blokir**).

---

## Bagian 10 (opsional) — Varian COD

Ulangi cepat dengan metode **COD** (butuh akun cukup umur; atau set `cod_min_account_age_days=0`):

46. [ ] **[A]** Posting tugas baru offline, metode **COD**, harga Rp 10.000–Rp 500.000.
47. [ ] **[B]** Ambil tugas (COD) → status langsung **Dikerjakan** (tanpa escrow).
48. [ ] Konfirmasi selesai seperti biasa. Harapan: komisi COD jadi utang di akun B (cek `/dompet`).

---

## Bagian 11 (opsional) — Gate verifikasi

49. [ ] SQL Editor: aktifkan gate.

    ```sql
    update app_settings set value='100000'::jsonb where key='require_identity_over_idr';
    ```
50. [ ] **[B]** Kalau B **belum** verifikasi, coba ambil tugas escrow ≥ Rp 100.000 → ditolak `IDENTITY_REQUIRED`.
51. [ ] **[B]** Selesaikan eKYC mock (Bagian 8) → ambil tugas lagi → berhasil.
52. [ ] SQL Editor: matikan lagi.

    ```sql
    update app_settings set value='0'::jsonb where key='require_identity_over_idr';
    ```

---

## Ringkasan status tugas per tahap

| Tahap                    | Status di UI              |
| ------------------------ | ------------------------- |
| Setelah publish          | Dibuka                    |
| Requester terima tawaran | Didanai (escrow terkunci) |
| Solver check-in          | Dikerjakan                |
| Solver kirim bukti       | Dikirim                   |
| Requester konfirmasi     | Selesai                   |

---

## Kalau tersendat

| Gejala                                | Solusi cepat                                                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tugas A tak muncul di feed B          | Dekatkan lokasi / perbesar radius di `/beranda`; pastikan tugas offline.                                                            |
| Check-in `OUT_OF_RANGE`               | Lokasi GPS jauh dari titik tugas → naikkan sementara: `update app_settings set value='100000'::jsonb where key='checkin_radius_m';` |
| COD tidak eligible                    | Umur akun < 1 hari → `update app_settings set value='0'::jsonb where key='cod_min_account_age_days';`                               |
| Chat/foto tidak muncul                | Refresh 1x (ada fallback poll 20s); pastikan bucket `chat` ada (migration Fase 4).                                                  |
| Tombol kirim bukti tak aktif          | Checklist belum semua dicentang atau bukti tujuan (untuk rute) belum diunggah.                                                      |
| Revisi ditolak                        | Revisi maksimal 1x per tugas.                                                                                                       |
| Error `column ... does not exist`     | Migration belum di-apply.                                                                                                           |
| `next-env.d.ts` berubah setelah build | `git checkout -- apps/web/next-env.d.ts`                                                                                            |
