import { Badge, Button, Icon, Logo } from "@siapsuruh/ui";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Kebijakan Privasi" };

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default function PrivasiPage() {
  return (
    <>
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Logo href="/" />
          <div className="row gap-8">
            <Button asChild variant="ghost" size="sm">
              <Link href="/">
                <Icon name="arrow-left" /> Beranda
              </Link>
            </Button>
            <Button asChild size="sm">
              <a href={`${APP_URL}/masuk`}>Masuk</a>
            </Button>
          </div>
        </div>
      </header>

      <main className="page page--narrow legal" style={{ paddingTop: 32 }}>
        <Badge variant="primary" icon="lock">
          Privasi
        </Badge>
        <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.6px", marginTop: 12 }}>
          Kebijakan Privasi
        </h1>
        <p className="mt-8">
          Terakhir diperbarui: Desember 2026. Dokumen ini menjelaskan bagaimana Siapsuruh memproses
          data sesuai UU PDP No. 27/2022.
        </p>

        <h2>1. Data yang kami kumpulkan</h2>
        <ul>
          <li>Data akun: nama, email, avatar, dan bio yang kamu isi.</li>
          <li>Data tugas: deskripsi, foto bukti, checklist, dan status pekerjaan.</li>
          <li>Data lokasi: lokasi kasar di feed dan lokasi persis hanya setelah kesepakatan.</li>
          <li>Data transaksi: saldo, dana ditahan, poin, dan riwayat ledger.</li>
          <li>Data teknis: perangkat, log error, dan sinyal anti-fraud.</li>
        </ul>

        <h2>2. Cara kami memakai data</h2>
        <p>
          Data dipakai untuk menjalankan marketplace: menampilkan tugas terdekat, mengamankan dana,
          mencegah penipuan, dan memberi dukungan. Teks tugas dapat diproses oleh penyedia AI (Groq)
          untuk penataan dan pemeriksaan keamanan. Log AI menyimpan hash, bukan teks mentah.
        </p>

        <h2>3. Berbagi data</h2>
        <p>
          Kami tidak menjual data pribadi. Data dibagikan hanya kepada pemroses yang diperlukan
          (Supabase, Vercel, Groq, penyedia push) dengan perjanjian yang sesuai, atau kepada pihak
          berwenang bila diwajibkan hukum.
        </p>

        <h2>4. Lokasi dan privasi</h2>
        <p>
          Lokasi persis tidak pernah ditampilkan di feed publik. Akses lokasi persis dibatasi untuk
          Peminta dan Pengerja terpilih, dan hanya saat status tugas mengizinkan. Kamu dapat menolak
          izin lokasi; tugas online tetap bisa digunakan.
        </p>

        <h2>5. Retensi dan hakmu</h2>
        <p>
          Bukti pekerjaan dihapus 90 hari setelah tugas selesai. Kamu berhak mengakses, memperbaiki,
          dan menghapus akunmu. Permintaan dapat dikirim lewat menu Privasi &amp; Keamanan atau
          email dukungan.
        </p>

        <h2>6. Cookie dan analitik</h2>
        <p>
          Kami hanya memakai cookie esensial. Analitik produk bersifat opt-in dan tidak mengirim
          teks tugas atau lokasi persis.
        </p>

        <div className="notice notice--info mt-24">
          <Icon name="info" />
          <span>
            Dokumen ini adalah contoh untuk prototipe desain. Versi produksi perlu ditinjau oleh
            penasihat hukum.
          </span>
        </div>

        <Button asChild variant="outline" className="mt-24">
          <Link href="/">
            <Icon name="arrow-left" /> Kembali ke Beranda
          </Link>
        </Button>
      </main>
    </>
  );
}
