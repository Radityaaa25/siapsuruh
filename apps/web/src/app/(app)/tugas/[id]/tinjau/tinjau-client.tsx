"use client";

import { Avatar, Badge, Button, Card, Icon, type Step, Stepper } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";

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
  const { state, confirmJob, requestRevision } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const [busy, setBusy] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [showRevision, setShowRevision] = useState(false);

  if (!job && loading) return <JobPageLoading />;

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

  if (job.role !== "requester" && job.role !== "solver") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Hanya untuk pihak tugas</h3>
        <p>Bukti pekerjaan hanya bisa dilihat Requester dan Solver tugas ini.</p>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali</Link>
        </Button>
      </Card>
    );
  }

  const doneCount = job.checklist.filter((item) => item.done).length;
  const photos = job.proofPhotos ?? [];
  const completed = job.status === "completed";
  const canReview = job.role === "requester" && job.status === "submitted";
  const proofAuthor = job.role === "solver" ? state.profile.name : (job.solver?.name ?? "Solver");
  const proofInitials =
    job.role === "solver" ? state.profile.initials : (job.solver?.initials ?? "SV");

  async function confirm() {
    if (busy) return;
    setBusy(true);
    try {
      await confirmJob(id);
      toast.success("Pekerjaan dikonfirmasi. Dana diteruskan ke Solver.");
      router.push(`/tugas/${id}/selesai`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function sendRevision() {
    const note = revisionNote.trim();
    if (note.length < 3) {
      toast.error("Tulis catatan revisi minimal 3 karakter.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await requestRevision(id, note);
      toast.success("Permintaan revisi dikirim ke Solver.");
      router.push(`/tugas/${id}/chat`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/tugasku" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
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
            <strong>Tugas sudah selesai.</strong> Pembayaran sudah diteruskan ke Solver.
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
            <span className="strong" style={{ fontSize: "0.875rem" }}>
              Bukti dari {proofAuthor}
            </span>
          </div>
          <Badge variant={photos.length ? "success" : "outline"} icon="camera">
            {photos.length ? `${photos.length} foto` : "Belum ada"}
          </Badge>
        </div>
        {photos.length === 0 ? (
          <div className="notice notice--warning mt-12">
            <Icon name="warning" />
            <span>Belum ada bukti foto yang diunggah oleh Solver.</span>
          </div>
        ) : (
          <>
            <div className="row gap-8 mt-12 wrap">
              {photos.slice(0, 3).map((photo) => (
                <div
                  className="photo-thumb"
                  key={photo}
                  style={{ width: 72, height: 56, borderRadius: 10 }}
                  title={photo}
                >
                  <Icon name="image" className="icon--sm" />
                </div>
              ))}
            </div>
            <p className="tiny muted mt-8" style={{ wordBreak: "break-word" }}>
              {photos.map((photo, index) =>
                /^https?:\/\//i.test(photo) ? (
                  <a
                    key={photo}
                    href={photo}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--primary-ink)", textDecoration: "underline" }}
                  >
                    {photo}
                    {index < photos.length - 1 ? " · " : ""}
                  </a>
                ) : (
                  <span key={photo}>
                    {photo}
                    {index < photos.length - 1 ? ", " : ""}
                  </span>
                ),
              )}
            </p>
          </>
        )}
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
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                {formatRupiah(job.price)}{" "}
                {completed ? "sudah dicairkan" : "akan dicairkan ke Solver"}
              </div>
              <div className="tiny">Termasuk poin +{job.points} untuk Solver</div>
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

      {showRevision && canReview ? (
        <Card className="card--pad mt-12">
          <div className="field">
            <label className="label" htmlFor="revisionNote">
              Catatan revisi <span className="opt">wajib</span>
            </label>
            <div className="textarea-wrap">
              <textarea
                className="textarea"
                id="revisionNote"
                maxLength={280}
                style={{ minHeight: 90 }}
                value={revisionNote}
                onChange={(event) => setRevisionNote(event.target.value)}
                placeholder="Contoh: sudut ruangan belum dibersihkan dan bukti kurang jelas."
              />
              <span className="char-count">{revisionNote.length}/280</span>
            </div>
          </div>
          <Button size="lg" block className="mt-12" onClick={sendRevision} disabled={busy}>
            <Icon name="send" /> Kirim Permintaan Revisi
          </Button>
        </Card>
      ) : null}

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          {completed ? (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/selesai`}>
                <Icon name="check-circle" /> Lihat Ringkasan
              </Link>
            </Button>
          ) : canReview ? (
            <>
              <Button
                variant="outline"
                size="lg"
                className="grow"
                disabled={busy}
                onClick={() => setShowRevision((value) => !value)}
              >
                <Icon name="refresh" /> Minta Revisi
              </Button>
              <Button size="lg" className="grow" onClick={confirm} disabled={busy}>
                <Icon name="check-circle" /> {busy ? "Memproses…" : "Konfirmasi Selesai"}
              </Button>
            </>
          ) : (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/chat`}>
                <Icon name={job.role === "solver" ? "clock" : "message"} />
                {job.role === "solver" ? "Menunggu Konfirmasi Requester" : "Kembali ke Chat"}
              </Link>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
