import { Badge, Button, Icon, Logo } from "@siapsuruh/ui";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Pusat Bantuan — Siapsuruh" };

const FAQ = [
  {
    q: "Bagaimana cara mengambil tugas?",
    a: "Buka Beranda atau Peta, pilih tugas yang cocok, lalu tekan Ambil Tugas. Untuk tugas offline, lakukan check-in saat sudah di lokasi.",
  },
  {
    q: "Kapan dana escrow dicairkan?",
    a: "Dana dicairkan setelah Requester meninjau bukti pekerjaan dan menekan konfirmasi selesai. Jika ada sengketa, admin meninjau bukti dari kedua pihak.",
  },
  {
    q: "Bagaimana cara verifikasi identitas?",
    a: "Buka Profil → Verifikasi & kepercayaan → Identitas (KTP). Di mode demo, verifikasi diselesaikan langsung. Di produksi, admin meninjau sesi eKYC sebelum badge aktif.",
  },
  {
    q: "Kenapa bukti sengketa saya gagal diunggah?",
    a: "Bukti harus berupa JPG, PNG, atau WebP maksimal 15 MB. Pastikan pekerjaan sudah dikirim dan kamu adalah Requester tugas tersebut.",
  },
  {
    q: "Apakah nomor telepon saya ditampilkan?",
    a: "Tidak. Profil publik hanya menampilkan nama, bio, rating, ulasan, dan badge verifikasi. Nomor telepon, rekening, dan dokumen identitas tetap privat.",
  },
];

export default function BantuanPage() {
  return (
    <>
      <header className="marketing-nav">
        <div className="marketing-nav-inner">
          <Logo href="/" />
          <div className="row gap-8">
            <Button asChild variant="ghost" size="sm">
              <Link href="/profil">
                <Icon name="arrow-left" /> Profil
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/masuk">Masuk</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="page page--narrow legal" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <Badge variant="primary" icon="help">
          Bantuan
        </Badge>
        <h1
          style={{ fontSize: "1.875rem", fontWeight: 800, letterSpacing: "-0.6px", marginTop: 12 }}
        >
          Pusat Bantuan
        </h1>
        <p className="mt-8">
          Jawaban singkat untuk pertanyaan yang paling sering muncul. Kalau masih bingung, hubungi
          tim Siapsuruh lewat email di bawah.
        </p>

        <div className="stack-lg mt-24">
          {FAQ.map((item) => (
            <section key={item.q}>
              <h2>{item.q}</h2>
              <p>{item.a}</p>
            </section>
          ))}
        </div>

        <div className="notice notice--info mt-24">
          <Icon name="mail" />
          <span>
            Butuh bantuan lain? Kirim email ke{" "}
            <a href="mailto:bantuan@siapsuruh.com">bantuan@siapsuruh.com</a>. Sertakan ID tugas bila
            pertanyaanmu terkait transaksi tertentu.
          </span>
        </div>

        <Button asChild variant="outline" className="mt-24">
          <Link href="/profil">
            <Icon name="arrow-left" /> Kembali ke Profil
          </Link>
        </Button>
      </main>
    </>
  );
}
