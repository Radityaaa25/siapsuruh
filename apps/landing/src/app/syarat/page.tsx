import { Badge, Button, Icon, Logo } from "@siapsuruh/ui";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Syarat Layanan" };

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default function SyaratPage() {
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
        <Badge variant="gold" icon="scale">
          Ketentuan
        </Badge>
        <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.6px", marginTop: 12 }}>
          Syarat Layanan
        </h1>
        <p className="mt-8">
          Dengan memakai Siapsuruh, kamu menyetujui ketentuan berikut. Siapsuruh adalah marketplace
          perantara antara Peminta dan Pengerja.
        </p>

        <h2>1. Kelayakan akun</h2>
        <p>
          Pengguna berusia 18 tahun atau lebih. Satu akun per orang. Kamu bertanggung jawab menjaga
          kerahasiaan kredensial dan aktivitas di akunmu.
        </p>

        <h2>2. Tugas yang dilarang</h2>
        <ul>
          <li>Tugas ilegal: narkoba, judi, pemalsuan dokumen, joki ujian/skripsi.</li>
          <li>Kekerasan, penagihan intimidatif, atau mencari/menguntit orang.</li>
          <li>Penipuan, pencucian uang, permintaan OTP/data rekening orang lain.</li>
          <li>
            Konten seksual, eksploitasi, barang terlarang, atau tugas berisiko tinggi tanpa
            pengaman.
          </li>
        </ul>
        <p>Tugas yang melanggar akan ditolak, dan akun dapat dibatasi atau ditangguhkan.</p>

        <h2>3. Pembayaran dan dana ditahan</h2>
        <p>
          Dana Peminta ditahan setelah tugas diambil Pengerja. Upah diteruskan setelah Peminta
          mengonfirmasi, atau otomatis setelah 24 jam tanpa respons. Biaya platform mengikuti
          pengaturan yang berlaku dan selalu ditampilkan sebelum konfirmasi.
        </p>

        <h2>4. Pembatalan</h2>
        <p>
          Sebelum check-in, dana dikembalikan penuh. Setelah check-in, Pengerja menerima kompensasi
          20% (maks Rp15.000) dan sisanya kembali ke Peminta. Pembatalan berulang dapat memengaruhi
          reputasi.
        </p>

        <h2>5. Rating dan sengketa</h2>
        <p>
          Kedua pihak dapat menilai secara blind. Rating tampil setelah kedua pihak mengisi atau 72
          jam. Sengketa ditinjau admin berdasarkan bukti dan checklist; keputusan tercatat di audit
          log.
        </p>

        <h2>6. Keselamatan</h2>
        <p>
          Gunakan chat internal, jangan bagikan nomor pribadi di awal, dan utamakan bertemu di
          tempat umum. Untuk tugas offline, konfirmasi detail lewat chat sebelum berangkat.
        </p>

        <h2>7. Batasan tanggung jawab</h2>
        <p>
          Siapsuruh memfasilitasi kesepakatan dan penahanan dana, namun tidak menjamin hasil karya.
          Sengketa diselesaikan melalui mekanisme platform. Untuk fase produksi, ketentuan ini perlu
          ditinjau oleh penasihat hukum.
        </p>

        <div className="notice notice--info mt-24">
          <Icon name="info" />
          <span>Dokumen ini adalah contoh untuk prototipe desain, bukan nasihat hukum.</span>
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
