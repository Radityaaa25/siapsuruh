"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";

export default function KondisiPage() {
  const { state, topup } = useDemo();

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/tugas/baru" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Kondisi Khusus Posting
            </div>
            <div className="topbar-sub">Empat keadaan yang harus ditangani dengan ramah</div>
          </div>
        </div>
      </div>

      <div className="stack-lg">
        <Card className="card--pad">
          <div className="row gap-10 mb-12">
            <span
              className="job-icon"
              style={{ background: "var(--info-container)", color: "var(--info)" }}
            >
              <Icon name="help" />
            </span>
            <div>
              <div className="strong">1. Butuh klarifikasi</div>
              <div className="tiny">Kami menanyakan satu hal sebelum melanjutkan</div>
            </div>
          </div>
          <p className="small">“Apakah di kosan ada lift atau harus naik tangga ke lantai 3?”</p>
          <div className="row gap-8 mt-12">
            <Button
              size="sm"
              onClick={() => toast.success("Jawaban dikirim. Kami melanjutkan analisis.")}
            >
              Naik tangga
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast.success("Jawaban dikirim. Kami melanjutkan analisis.")}
            >
              Ada lift
            </Button>
          </div>
        </Card>

        <Card className="card--danger card--pad">
          <div className="row gap-10 mb-12">
            <span
              className="job-icon"
              style={{ background: "var(--danger-container)", color: "var(--danger)" }}
            >
              <Icon name="gpp-maybe" />
            </span>
            <div>
              <div className="strong">2. Ditolak safety</div>
              <div className="tiny">Penjelasan netral, tanpa mengajari menghindari filter</div>
            </div>
          </div>
          <p className="small">
            Maaf, tugas ini belum bisa kami tayangkan. Coba perjelas kebutuhanmu dengan deskripsi
            kegiatan yang aman dan sesuai panduan komunitas.
          </p>
          <div className="row gap-8 mt-12">
            <Button asChild size="sm">
              <Link href="/tugas/baru">Ubah Tugas</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/syarat">Baca panduan</Link>
            </Button>
          </div>
        </Card>

        <Card className="card--warning card--pad">
          <div className="row gap-10 mb-12">
            <span
              className="job-icon"
              style={{ background: "var(--warning-container)", color: "var(--warning)" }}
            >
              <Icon name="clock" />
            </span>
            <div>
              <div className="strong">3. Menunggu tinjauan</div>
              <div className="tiny">Kami tidak yakin atau layanan safety sedang turun</div>
            </div>
          </div>
          <p className="small">
            Tugasmu kami tinjau dulu ya. Sementara tim memeriksa, berikut checklist standar yang
            disiapkan:
          </p>
          <ul className="checklist mt-8 small">
            <li>
              <span className="check-box">
                <Icon name="check" />
              </span>
              <span className="check-label">Tugas dikerjakan sesuai deskripsi</span>
            </li>
            <li>
              <span className="check-box">
                <Icon name="check" />
              </span>
              <span className="check-label">Unggah bukti foto hasil pekerjaan</span>
            </li>
          </ul>
          <div className="row gap-6 mt-8">
            <Badge variant="warning" dot>
              Menunggu tinjauan
            </Badge>
            <span className="tiny">Biasanya &lt; 30 menit</span>
          </div>
        </Card>

        <Card className="card--pad">
          <div className="row gap-10 mb-12">
            <span
              className="job-icon"
              style={{ background: "var(--warning-container)", color: "var(--warning)" }}
            >
              <Icon name="wallet" />
            </span>
            <div>
              <div className="strong">4. Saldo belum cukup</div>
              <div className="tiny">Arahkan top-up tanpa memblokir penyimpanan draf</div>
            </div>
          </div>
          <div className="row--between small">
            <span className="muted">Dana dibutuhkan</span>
            <strong>{formatRupiah(50_000)}</strong>
          </div>
          <div className="row--between small mt-4">
            <span className="muted">Saldo tersedia</span>
            <strong style={{ color: "var(--danger)" }}>{formatRupiah(state.balance)}</strong>
          </div>
          <div className="divider" style={{ margin: "10px 0" }} />
          <div className="row gap-8">
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await topup(50_000);
                  toast.success("Top up demo Rp50.000 berhasil.");
                } catch (error) {
                  toast.error(errorMessage(error));
                }
              }}
            >
              <Icon name="plus" /> Top-up Demo
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/dompet">Buka Dompet</Link>
            </Button>
          </div>
        </Card>
      </div>

      <Button asChild size="lg" block className="mt-24">
        <Link href="/tugas/baru">
          <Icon name="arrow-left" /> Kembali ke Posting
        </Link>
      </Button>
    </>
  );
}
