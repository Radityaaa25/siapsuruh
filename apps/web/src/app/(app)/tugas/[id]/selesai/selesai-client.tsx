"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";

const CATEGORY_ICON: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  perbaikan: "tool",
  kurir: "navigation",
  lainnya: "clipboard",
};

export function SelesaiClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { state, submitReview } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const [rating, setRating] = useState(job?.review?.rating ?? 0);
  const [comment, setComment] = useState(job?.review?.comment ?? "");
  const [busy, setBusy] = useState(false);

  if (!job && loading) return <JobPageLoading />;

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="check-circle" />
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
        <p>Ringkasan hanya bisa dilihat Requester dan Solver tugas ini.</p>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali</Link>
        </Button>
      </Card>
    );
  }

  if (job.status !== "completed") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="clock" />
        </div>
        <h3>Tugas belum selesai</h3>
        <p>Ringkasan pembayaran muncul setelah pekerjaan dikonfirmasi.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}`}>Kembali ke tugas</Link>
        </Button>
      </Card>
    );
  }

  const otherName = job.role === "requester" ? (job.solver?.name ?? "Solver") : job.poster.name;
  const isSolver = job.role === "solver";

  async function sendRating() {
    if (rating === 0) {
      toast.error("Pilih bintang dulu sebelum mengirim.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await submitReview(id, rating, comment.trim() || undefined);
      toast.success("Rating terkirim. Terima kasih!");
      router.push("/beranda");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <Link className="icon-btn" href="/tugasku" aria-label="Tutup">
          <Icon name="x" />
        </Link>
        <Badge variant="success" icon="check-circle">
          Selesai
        </Badge>
      </div>

      <div className="center" style={{ padding: "8px 0 4px" }}>
        <div className="success-burst">
          <Icon name="check" />
        </div>
        <h1 style={{ fontSize: "1.625rem", marginTop: 18, letterSpacing: "-0.5px" }}>
          {isSolver ? "Pembayaran cair!" : "Tugas selesai!"}
        </h1>
        <div className="row gap-8 mt-8" style={{ justifyContent: "center" }}>
          {isSolver ? (
            <>
              <span className="payout-pill">+{formatRupiah(job.price)}</span>
              <span className="points-pill" style={{ fontSize: "0.8125rem", padding: "4px 10px" }}>
                <Icon name="star-fill" /> +{job.points} poin
              </span>
            </>
          ) : (
            <span className="payout-pill">-{formatRupiah(job.price)}</span>
          )}
        </div>
        <p className="small muted mt-8">
          {isSolver
            ? "Saldo sudah masuk ke dompet Siapsuruh milikmu."
            : "Terima kasih. Dana diteruskan ke Solver dan keluar dari escrow."}
        </p>
      </div>

      <div className="grid-2--even mt-20">
        <Card className="card--pad">
          <h2 style={{ fontSize: "1rem" }}>Bagaimana kerja sama dengan {otherName}?</h2>
          <p className="tiny mt-4">Beri penilaian jujur untuk membantu komunitas.</p>
          <fieldset
            className="rating-stars mt-8"
            aria-label="Rating bintang"
            style={{ border: 0, padding: 0, margin: 0 }}
          >
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`${star} bintang`}
                className={rating >= star ? "is-on" : undefined}
                onClick={() => setRating(star)}
              >
                <Icon name="star-fill" />
              </button>
            ))}
          </fieldset>
          <div className="rating-caption">
            {rating > 0 ? `${rating} dari 5 bintang` : "Ketuk bintang untuk menilai"}
          </div>
          <div className="field mt-12">
            <label className="label" htmlFor="reviewText">
              Ulasan singkat <span className="opt">opsional</span>
            </label>
            <div className="textarea-wrap">
              <textarea
                className="textarea"
                id="reviewText"
                maxLength={280}
                style={{ minHeight: 96 }}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Contoh: datang tepat waktu dan sangat hati-hati…"
              />
              <span className="char-count">{comment.length}/280</span>
            </div>
          </div>
          <div className="notice notice--info mt-12" style={{ fontSize: "0.7812rem" }}>
            <Icon name="eye" />
            <span>
              Rating tampil setelah kedua pihak mengisi atau 72 jam. Ini menjaga penilaian tetap
              jujur.
            </span>
          </div>
          <Button size="lg" block className="mt-16" onClick={sendRating} disabled={busy}>
            <Icon name="star-fill" /> {busy ? "Mengirim…" : "Kirim Rating & Kembali"}
          </Button>
        </Card>

        <div className="stack">
          <Card className="card--pad">
            <div className="card-head">
              <h2>Ringkasan</h2>
              <Badge variant="success">Beres</Badge>
            </div>
            <div className="row gap-10">
              <span className="job-icon">
                <Icon name={CATEGORY_ICON[job.category] ?? "package"} />
              </span>
              <div>
                <div className="strong" style={{ fontSize: "0.875rem" }}>
                  {job.title}
                </div>
                <div className="tiny">{otherName} • hari ini</div>
              </div>
            </div>
            <div className="divider" />
            <div className="row--between small">
              <span className="muted">Upah</span>
              <strong style={{ color: "var(--success)" }}>+{formatRupiah(job.price)}</strong>
            </div>
            <div className="row--between small mt-4">
              <span className="muted">Poin</span>
              <strong style={{ color: "var(--tier-gold)" }}>+{job.points} poin</strong>
            </div>
            <div className="row--between small mt-4">
              <span className="muted">Total tugas selesai</span>
              <strong>{state.profile.completed + 1}</strong>
            </div>
          </Card>
          <Card className="card--pad">
            <div className="row gap-8 mb-8">
              <span style={{ color: "var(--tier-gold)" }}>
                <Icon name="star-fill" />
              </span>
              <span className="strong" style={{ fontSize: "0.875rem" }}>
                Poin makin dekat
              </span>
            </div>
            <p className="tiny">Kamu butuh 20 poin lagi untuk menukar 500 poin menjadi saldo.</p>
            <div className="progress mt-8">
              <span style={{ width: "96%" }} />
            </div>
            <Button asChild variant="ghost" size="sm" block className="mt-12">
              <Link href="/dompet">
                <Icon name="wallet" /> Buka Dompet
              </Link>
            </Button>
          </Card>
          <Card className="card--soft card--pad">
            <div className="row gap-8 mb-8">
              <span style={{ color: "var(--primary-ink)" }}>
                <Icon name="share" />
              </span>
              <span className="strong" style={{ fontSize: "0.875rem" }}>
                Ajak teman
              </span>
            </div>
            <p className="tiny" style={{ color: "var(--on-primary-soft)" }}>
              Bagikan Siapsuruh ke teman kosanmu dan dapatkan poin tambahan.
            </p>
            <Button
              variant="outline"
              size="sm"
              block
              className="mt-8"
              onClick={() => {
                navigator.clipboard?.writeText(window.location.origin);
                toast.success("Tautan undangan disalin.");
              }}
            >
              <Icon name="copy" /> Salin tautan
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
