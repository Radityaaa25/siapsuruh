import { Button, Icon, Logo, ThemeToggle } from "@siapsuruh/ui";
import Link from "next/link";
import { AppPreview } from "@/components/app-preview";
import { JobCards } from "@/components/job-cards";
import { LandingMotion } from "@/components/landing-motion";
import { NavMenu } from "@/components/nav-menu";
import { PlaneIcon } from "@/components/plane-icon";
import { TypeCycle } from "@/components/type-cycle";
import { appUrl as app } from "@/lib/url";

const HEADLINES = [
  "Bantuan cepat, harga wajar, tanpa drama.",
  "Tulis satu kalimat. Sisanya kami rapikan.",
  "Dana aman sampai pekerjaan beres.",
] as const;

const navLinks = [
  { label: "Cara kerja", href: "#cara-kerja" },
  { label: "Jasa", href: "#jasa" },
  { label: "Keamanan", href: "#aman" },
  { label: "Untuk Pengerja", href: "#untuk-pengerja" },
  { label: "FAQ", href: "#faq" },
];

const safety = [
  {
    title: "Lokasi bertahap",
    body: "Lokasi kasar di feed. Titik persis hanya terbuka untuk Pengerja yang sudah terpilih.",
  },
  {
    title: "Dana ditahan sistem",
    body: "Pembayaran diverifikasi lewat gateway berlisensi. Peminta tidak bisa menandai lunas sendiri.",
  },
  {
    title: "Reputasi dua arah",
    body: "Rating dan riwayat tugas membangun kepercayaan untuk kedua sisi.",
  },
  {
    title: "Chat internal",
    body: "Nomor HP dan alamat lengkap tetap aman sampai kedua pihak sepakat bertemu.",
  },
] as const;

const faqs = [
  {
    q: "Apakah harus unduh aplikasi?",
    a: "Tidak. Siapsuruh adalah web app yang langsung terbuka dari browser. Kalau sering dipakai, kamu bisa memasangnya ke layar utama seperti aplikasi biasa.",
  },
  {
    q: "Bagaimana cara kerja dana ditahan?",
    a: "Saat Pengerja mengambil tugas, Peminta membayar lewat QRIS, e-wallet, atau virtual account. Dana ditahan oleh sistem dan baru diteruskan setelah pekerjaan dikonfirmasi, atau otomatis setelah batas waktu tanpa respons.",
  },
  {
    q: "Berapa biaya memakai Siapsuruh?",
    a: "Mendaftar dan memasang tugas gratis. Biaya platform, jika ada, selalu ditampilkan sebelum pembayaran. Tidak ada biaya tersembunyi.",
  },
  {
    q: "Bisa untuk tugas online?",
    a: "Bisa. Selain tugas offline di sekitar, Siapsuruh mendukung tugas online seperti desain, input data, dan riset kecil dengan bukti pekerjaan yang jelas.",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="lp">
      <LandingMotion />
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Logo href="/" />
          <nav className="lp-nav-links" aria-label="Navigasi utama">
            {navLinks.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </nav>
          <div className="lp-nav-actions">
            <ThemeToggle />
            <a className="lp-nav-login" href={app("/masuk")}>
              Masuk
            </a>
            <NavMenu links={navLinks} />
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero" id="hero">
          <div className="lp-hero-glow" aria-hidden="true" />
          <div className="lp-wrap lp-hero-inner">
            <div className="lp-hero-copy">
              <span className="lp-eyebrow">Marketplace micro-job · Indonesia</span>
              <h1 className="lp-hero-title">
                <TypeCycle phrases={HEADLINES} />
              </h1>
              <p className="lp-hero-lead">
                Tulis kebutuhanmu dalam satu kalimat. Siapsuruh merapikannya menjadi checklist,
                estimasi waktu, dan harga yang masuk akal—lalu menghubungkanmu dengan Pengerja
                terdekat.
              </p>
              <div className="lp-hero-actions">
                <Button asChild size="lg">
                  <a href={app("/tugas/baru")}>
                    <PlaneIcon /> <span className="btn-label">Posting tugas</span>
                  </a>
                </Button>
                <a className="lp-text-link" href={app("/beranda")}>
                  Cari penghasilan <Icon name="arrow-right" />
                </a>
              </div>
              <div className="lp-hero-meta">
                <span>Gratis mendaftar</span>
                <span>Dana ditahan</span>
                <span>Web + PWA</span>
              </div>
            </div>

            <div className="lp-hero-visual">
              <div
                className="lp-blob lp-blob-a"
                data-parallax
                data-speed="0.3"
                aria-hidden="true"
              />
              <div
                className="lp-blob lp-blob-b"
                data-parallax
                data-speed="-0.22"
                aria-hidden="true"
              />
              <AppPreview />
              <div className="lp-float lp-float-a">
                <span className="lp-float-icon is-green">
                  <Icon name="shield-check" />
                </span>
                <div>
                  <strong>Dana ditahan</strong>
                  <small>Rilis setelah beres</small>
                </div>
              </div>
              <div className="lp-float lp-float-b">
                <span className="lp-float-icon">
                  <Icon name="map-pin" />
                </span>
                <div>
                  <strong>Pengerja terdekat</strong>
                  <small>Radius 1–5 km</small>
                </div>
              </div>
              <div className="lp-float lp-float-c">
                <span className="lp-float-icon is-gold">
                  <Icon name="check" />
                </span>
                <div>
                  <strong>Beres.</strong>
                  <small>Upah cair otomatis</small>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-wrap lp-proof">
            {[
              { value: "< 30 detik", label: "Dari ide jadi tugas tayang" },
              { value: "1–5 km", label: "Radius tugas di sekitarmu" },
              { value: "0 instal", label: "Cukup buka lewat browser" },
            ].map((item) => (
              <div className="lp-proof-item" key={item.label}>
                <strong>{item.value}</strong>
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-how" id="cara-kerja">
          <div className="lp-how-pin">
            <div className="lp-wrap">
              <div className="lp-how-head" data-reveal>
                <span className="lp-kicker">Cara kerja</span>
                <h2 data-words>Dari satu kalimat, jadi pekerjaan yang jelas.</h2>
                <p>Gulir untuk melihat tiga langkah. Tanpa formulir panjang.</p>
              </div>

              <div className="lp-how-track">
                <article className="lp-how-panel">
                  <div className="lp-how-copy">
                    <span className="lp-how-num">01</span>
                    <h3>Tulis kebutuhan</h3>
                    <p>
                      Satu kalimat sudah cukup. Tidak perlu memilih kategori atau mengisi formulir
                      panjang.
                    </p>
                  </div>
                  <div className="lp-how-card">
                    <div className="lp-how-card-top">
                      <span className="lp-how-avatar">K</span>
                      <span>Kamu</span>
                    </div>
                    <p className="lp-how-prompt">
                      Tolong angkatin kulkas ke lantai 3, sore ini.
                      <span className="lp-typing-caret" aria-hidden="true" />
                    </p>
                    <div className="lp-how-tags">
                      <span>Angkat barang</span>
                      <span>±30 menit</span>
                    </div>
                  </div>
                </article>

                <article className="lp-how-panel">
                  <div className="lp-how-copy">
                    <span className="lp-how-num">02</span>
                    <h3>Tinjau hasilnya</h3>
                    <p>
                      Siapsuruh menyusun checklist, estimasi waktu, dan rentang harga. Kamu tetap
                      yang memutuskan.
                    </p>
                  </div>
                  <div className="lp-how-card">
                    <div className="lp-how-card-top">
                      <span className="lp-how-ai">
                        <Icon name="sparkles" /> Dirapikan AI
                      </span>
                      <span className="lp-how-badge">Contoh</span>
                    </div>
                    <ul className="lp-how-checklist">
                      <li>
                        <Icon name="check" /> Naikkan kulkas ke lantai 3
                      </li>
                      <li>
                        <Icon name="check" /> Siapkan troli &amp; tali
                      </li>
                      <li>
                        <Icon name="check" /> Estimasi 30 menit
                      </li>
                    </ul>
                    <div className="lp-how-price">
                      <span>Rentang harga</span>
                      <strong>Rp45.000–55.000</strong>
                    </div>
                  </div>
                </article>

                <article className="lp-how-panel">
                  <div className="lp-how-copy">
                    <span className="lp-how-num">03</span>
                    <h3>Selesaikan, lalu cair</h3>
                    <p>
                      Dana ditahan sejak tugas diambil dan diteruskan setelah pekerjaan dikonfirmasi
                      selesai.
                    </p>
                  </div>
                  <div className="lp-how-card">
                    <div className="lp-how-card-top">
                      <span>Status dana</span>
                      <span className="lp-how-badge is-green">Aman</span>
                    </div>
                    <div className="lp-how-money">
                      <span>Ditahan sistem</span>
                      <strong>Rp50.000</strong>
                    </div>
                    <div className="lp-how-flow">
                      <span className="is-done">Dibayar</span>
                      <span className="is-done">Ditahan</span>
                      <span className="is-now">Cair</span>
                    </div>
                    <p className="lp-how-note">Tunai (COD) juga tersedia untuk tugas offline.</p>
                  </div>
                </article>
              </div>

              <div className="lp-how-hint" aria-hidden="true">
                <span /> Gulir
              </div>
            </div>
          </div>
        </section>

        <section className="lp-section lp-jasa-section" id="jasa">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal>
              <span className="lp-kicker">Jasa</span>
              <div>
                <h2 data-words>Hampir semua tugas kecil, ada Pengerjanya.</h2>
                <p>
                  Dari angkat barang sampai tugas online. Pilih yang cocok, atau tulis kebutuhanmu
                  sendiri dalam satu kalimat.
                </p>
              </div>
            </div>
            <div className="lp-jasa-viewport">
              <JobCards />
            </div>
          </div>
        </section>

        <section className="lp-section lp-section--line lp-section--aman" id="aman">
          <div className="lp-wrap">
            <div className="lp-section-head" data-reveal>
              <span className="lp-kicker">Keamanan</span>
              <div>
                <h2 data-words>Aman untuk dua sisi.</h2>
                <p>
                  Bukan sekadar janji. Setiap alur dirancang supaya kamu tahu ke mana uang dan
                  datamu pergi.
                </p>
              </div>
            </div>

            <div className="lp-split">
              <div className="lp-check-list" data-stagger>
                {safety.map((item) => (
                  <div className="lp-check-row" key={item.title}>
                    <span className="lp-check-icon">
                      <Icon name="check" />
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <p>{item.body}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="lp-receipt" data-reveal data-stagger data-parallax data-speed="0.12">
                <div className="lp-receipt-head">
                  <span>Rincian dana</span>
                  <span>#SP-4821</span>
                </div>
                <div className="lp-receipt-row">
                  <span>Imbalan tugas</span>
                  <strong>Rp50.000</strong>
                </div>
                <div className="lp-receipt-row">
                  <span>Biaya layanan</span>
                  <strong>Rp0</strong>
                </div>
                <div className="lp-receipt-row">
                  <span>Metode bayar</span>
                  <strong>QRIS</strong>
                </div>
                <div className="lp-receipt-total">
                  <span>Ditahan sistem</span>
                  <strong>Rp50.000</strong>
                </div>
                <div className="lp-receipt-status">
                  <i /> Dana aman · verifikasi webhook
                </div>
                <div className="lp-receipt-track" aria-hidden="true">
                  <div>
                    <i /> Dibayar
                  </div>
                  <div>
                    <i /> Ditahan
                  </div>
                  <div>
                    <i /> Cair
                  </div>
                </div>
                <p className="lp-receipt-note">
                  Dana diteruskan ke Pengerja setelah pekerjaan dikonfirmasi.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-solver" id="untuk-pengerja">
          <div className="lp-wrap lp-solver-inner">
            <div data-reveal>
              <span className="lp-kicker lp-kicker--light">Untuk Pengerja</span>
              <h2 data-words>Waktu luang bisa jadi penghasilan.</h2>
              <p>
                Lihat tugas di radius terdekat, ambil yang cocok, kerjakan, lalu terima upah plus
                poin. Tanpa modal dan tanpa proses lamaran panjang.
              </p>
              <div className="lp-solver-list" data-stagger>
                <span>
                  <Icon name="check" /> Upah cair setelah pekerjaan dikonfirmasi
                </span>
                <span>
                  <Icon name="check" /> Poin bisa ditukar jadi saldo
                </span>
                <span>
                  <Icon name="check" /> Chat internal, nomor HP tetap aman
                </span>
              </div>
              <Button asChild size="lg" className="mt-24">
                <a href={app("/masuk")}>
                  <span className="btn-label">Buat akun Pengerja</span> <PlaneIcon />
                </a>
              </Button>
            </div>

            <div className="lp-earn" data-reveal data-parallax data-speed="-0.1">
              <div className="lp-earn-head">
                <div className="lp-earn-user">
                  <span className="lp-avatar">RN</span>
                  <div>
                    <strong>Rani</strong>
                    <span>Pengerja · Dago, Bandung</span>
                  </div>
                </div>
                <span className="lp-earn-status">Aktif</span>
              </div>
              <div className="lp-earn-total">
                <span>
                  Penghasilan minggu ini <em className="lp-contoh">Contoh</em>
                </span>
                <strong data-count="285000" data-prefix="Rp">
                  Rp285.000
                </strong>
              </div>
              <div className="lp-earn-rows" data-stagger>
                <div className="lp-earn-row">
                  <span>Angkat kulkas · selesai</span>
                  <strong data-count="50000" data-prefix="+Rp">
                    +Rp50.000
                  </strong>
                </div>
                <div className="lp-earn-row">
                  <span>Antri resep apotek</span>
                  <strong data-count="35000" data-prefix="+Rp">
                    +Rp35.000
                  </strong>
                </div>
                <div className="lp-earn-row">
                  <span>Bonus reputasi</span>
                  <strong>+25 poin</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-section lp-section--faq" id="faq">
          <div className="lp-wrap lp-faq">
            <div className="lp-faq-head" data-reveal>
              <span className="lp-kicker">FAQ</span>
              <h2 data-words>Masih ada yang bikin ragu?</h2>
              <p>
                Jawaban singkat untuk pertanyaan yang paling sering muncul sebelum posting tugas
                pertama.
              </p>
            </div>
            <div className="lp-faq-list" data-stagger>
              {faqs.map((item) => (
                <details className="lp-faq-item" key={item.q}>
                  <summary>
                    {item.q} <Icon name="plus" />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-cta">
          <div className="lp-cta-glow" aria-hidden="true" data-parallax data-speed="-0.18" />
          <div className="lp-wrap lp-cta-inner">
            <div data-reveal data-parallax data-speed="0.1">
              <span className="lp-kicker lp-kicker--light">Mulai hari ini</span>
              <h2 data-words>Mulai dari satu kalimat.</h2>
              <p>Posting tugas pertamamu, atau ambil tugas yang ada di sekitarmu.</p>
            </div>
            <div className="lp-cta-actions" data-reveal>
              <Button asChild variant="white" size="lg">
                <a href={app("/tugas/baru")}>
                  <span className="btn-label">Posting tugas</span> <PlaneIcon />
                </a>
              </Button>
              <a className="lp-cta-link" href={app("/beranda")}>
                Cari tugas
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <Logo href="/" />
              <p>
                Marketplace micro-job Indonesia. Bantuan cepat, harga wajar, dan dana yang aman
                untuk kedua pihak.
              </p>
            </div>
            <div className="lp-footer-col">
              <h3>Produk</h3>
              <a href={app("/tugas/baru")}>Posting tugas</a>
              <a href={app("/beranda")}>Cari tugas</a>
              <a href={app("/dompet")}>Dompet &amp; poin</a>
              <a href={app("/masuk")}>Masuk</a>
            </div>
            <div className="lp-footer-col">
              <h3>Lainnya</h3>
              <Link href="/kebijakan-privasi">Kebijakan privasi</Link>
              <Link href="/syarat">Syarat layanan</Link>
              <a href="#faq">FAQ</a>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>© 2026 Siapsuruh. Dibuat untuk komunitas lokal.</span>
            <span>Bahasa Indonesia · Web PWA</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
