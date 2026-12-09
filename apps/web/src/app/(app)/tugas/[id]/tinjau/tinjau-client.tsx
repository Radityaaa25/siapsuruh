"use client";

import { Avatar, Badge, Button, Card, Icon, type Step, Stepper } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";

function stepsFor(job: Job): Step[] {
  return ["Dibuka", "Disepakati", "Dikerjakan", "Dikirim", "Selesai"].map((label, i) => ({
    label,
    done: job.status === "completed" ? true : i < 3,
    active: job.status === "completed" ? i === 4 : i === 3,
  }));
}

export function TinjauClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { state, getJob, confirmJob } = useDemo();
  const job = getJob(id);

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="eye" />
        </div>
        <h3>Tugas tidak ditemukan</h3>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali</Link>
        </Button>
      </Card>
    );
  }

  const doneCount = job.checklist.filter((item) => item.done).length;
  const photos = job.proofPhotos ?? [];
  const completed = job.status === "completed";
  const proofAuthor = job.role === "solver" ? state.profile.name : "Pengerja";
  const proofInitials = job.role === "solver" ? state.profile.initials : "PJ";

  function confirm() {
    confirmJob(id);
    toast.success("Pekerjaan dikonfirmasi. Dana diteruskan ke Pengerja.");
    router.push(`/tugas/${id}/selesai`);
  }

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/tugasku" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: 18 }}>
              Tinjau Bukti Tugas
            </div>
            <div className="topbar-sub">Periksa sebelum dana dicairkan</div>
          </div>
        </div>
        <Badge variant={completed ? "success" : "info"} dot>
          {completed ? "Selesai" : "Dikirim"}
        </Badge>
      </div>

      <Stepper compact steps={stepsFor(job)} />

      {completed ? (
        <div className="notice notice--success mt-16 mb-16">
          <Icon name="check-circle" />
          <span>
            <strong>Tugas sudah selesai.</strong> Pembayaran sudah diteruskan ke Pengerja.
          </span>
        </div>
      ) : (
        <div className="notice notice--warning mt-16 mb-16">
          <Icon name="clock" />
          <span>
            <strong>Dana otomatis cair dalam 23 jam 12 menit.</strong> Tinjau bukti sekarang atau
            ajukan revisi bila belum sesuai.
          </span>
        </div>
      )}

      <Card className="card--pad mb-16">
        <div className="row--between mb-12">
          <div className="row gap-8">
            <Avatar>{proofInitials}</Avatar>
            <span className="strong" style={{ fontSize: 14 }}>
              Bukti dari {proofAuthor}
            </span>
          </div>
          <Badge variant="success" icon="camera">
            Diambil via kamera
          </Badge>
        </div>
        <div className="photo-thumb">
          <div style={{ display: "grid", gap: 6, placeItems: "center", textAlign: "center" }}>
            <Icon name="camera" size={40} />
            <span className="small strong" style={{ color: "var(--on-primary)" }}>
              Foto bukti pekerjaan
            </span>
            <span className="tiny" style={{ color: "var(--on-primary)", opacity: 0.75 }}>
              Pratinjau keamanan · {photos.length || 3} foto
            </span>
          </div>
          <span className="badge badge--success pt-badge">
            <Icon name="check-circle" /> Timestamp server
          </span>
        </div>
        <div className="row gap-8 mt-12">
          {(photos.length > 0 ? photos : ["bukti-1.jpg", "bukti-2.jpg", "bukti-3.jpg"])
            .slice(0, 3)
            .map((photo) => (
              <div
                className="photo-thumb"
                key={photo}
                style={{ width: 72, height: 56, borderRadius: 10 }}
                title={photo}
              >
                <Icon name="camera" className="icon--sm" />
              </div>
            ))}
        </div>
      </Card>

      <Card className="card--pad mb-16">
        <div className="card-head">
          <h2>Checklist</h2>
          <Badge variant="success" icon="check-circle">
            {doneCount}/{job.checklist.length} selesai
          </Badge>
        </div>
        <ul className="checklist checklist--readonly">
          {job.checklist.map((item) => (
            <li key={item.id} className={item.done ? "is-checked" : undefined}>
              <span className="check-box">
                <Icon name="check" />
              </span>
              <span className="check-label">{item.label}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="card--pad mb-16">
        <div className="row--between">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--success-container)", color: "var(--success)" }}
            >
              <Icon name="payments" />
            </span>
            <div>
              <div className="strong" style={{ fontSize: 14 }}>
                {formatRupiah(job.price)}{" "}
                {completed ? "sudah dicairkan" : "akan dicairkan ke Pengerja"}
              </div>
              <div className="tiny">Termasuk poin +{job.points} untuk Pengerja</div>
            </div>
          </div>
        </div>
        <div className="divider" />
        <div className="row--between small">
          <span className="muted">Dari escrow</span>
          <strong>{formatRupiah(job.price)}</strong>
        </div>
        <div className="row--between small mt-4">
          <span className="muted">Saldo kamu setelah konfirmasi</span>
          <strong>{formatRupiah(completed ? state.balance : state.balance + job.price)}</strong>
        </div>
      </Card>

      <div className="notice notice--neutral">
        <Icon name="help" />
        <span>
          Ada kendala? Kamu bisa meminta <strong>1x revisi</strong> dengan catatan, atau mengajukan
          sengketa bila hasil tidak sesuai checklist.
        </span>
      </div>

      <Button asChild variant="dangerSoft" block className="mt-12">
        <Link href={`/tugas/${id}/sengketa`}>
          <Icon name="gavel" /> Ajukan Sengketa
        </Link>
      </Button>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          {completed ? (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/selesai`}>
                <Icon name="check-circle" /> Lihat Ringkasan
              </Link>
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="lg"
                className="grow"
                onClick={() => toast.success("Permintaan revisi dikirim beserta catatanmu.")}
              >
                <Icon name="refresh" /> Minta Revisi
              </Button>
              <Button size="lg" className="grow" onClick={confirm}>
                <Icon name="check-circle" /> Konfirmasi Selesai
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
