"use client";

import { Avatar, Badge, Button, Card, Icon } from "@siapsuruh/ui";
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

export function TawarClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { state, makeOffer } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const existing = state.offers.find((offer) => offer.jobId === id);
  const [amount, setAmount] = useState(
    existing?.amount ?? (job ? Math.round((job.price * 1.2) / 1_000) * 1_000 : 50_000),
  );
  const [message, setMessage] = useState(existing?.message ?? "");
  const [busy, setBusy] = useState(false);

  if (!job && loading) return <JobPageLoading />;

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="scale" />
        </div>
        <h3>Tugas tidak ditemukan</h3>
        <Button asChild className="mt-12">
          <Link href="/beranda">Kembali</Link>
        </Button>
      </Card>
    );
  }

  const min = Math.max(10_000, Math.round((job.price * 0.5) / 1_000) * 1_000);
  const max = Math.round((job.price * 1.5) / 1_000) * 1_000;

  if (job.role === "requester") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Ini tugasmu sendiri</h3>
        <p>Tunggu tawaran dari Solver, lalu jawab lewat chat.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/chat`}>Buka Chat</Link>
        </Button>
      </Card>
    );
  }

  if (job.status !== "open") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Tugas sudah tidak menerima tawaran</h3>
        <p>Status tugas saat ini: {job.status}.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}`}>Kembali ke tugas</Link>
        </Button>
      </Card>
    );
  }

  async function submit() {
    if (amount < min || amount > max) {
      toast.error(`Nominal harus antara ${formatRupiah(min)} dan ${formatRupiah(max)}.`);
      return;
    }
    setBusy(true);
    try {
      await makeOffer(id, amount, message.trim());
      toast.success("Tawaran terkirim. Menunggu jawaban requester.");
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
          <Link className="icon-btn" href={`/tugas/${id}`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Tawar Harga
            </div>
            <div className="topbar-sub">Putaran {existing ? 2 : 1} dari 3</div>
          </div>
        </div>
        <Badge variant="outline" icon="scale">
          Negosiasi
        </Badge>
      </div>

      <Card className="card--pad mb-16">
        <div className="row--between">
          <div className="row gap-10">
            <span className="job-icon">
              <Icon name={CATEGORY_ICON[job.category] ?? "package"} />
            </span>
            <div>
              <div className="strong" style={{ fontSize: "0.9062rem" }}>
                {job.title}
              </div>
              <div className="tiny">
                {job.poster.name} • {job.area.split(",")[0]} ± {job.distanceM} m
              </div>
            </div>
          </div>
          <span className="price">{formatRupiah(job.price)}</span>
        </div>
      </Card>

      {existing ? (
        <Card className="card--pad mb-16">
          <div className="row gap-10 row--top">
            <Avatar variant="teal">{state.profile.initials}</Avatar>
            <div className="grow">
              <div className="row--between">
                <span className="strong" style={{ fontSize: "0.875rem" }}>
                  Tawaranmu
                </span>
                <Badge variant="warning">putaran 1/3</Badge>
              </div>
              {existing.message ? <p className="small mt-4">“{existing.message}”</p> : null}
              <div className="row gap-8 mt-8">
                <span className="price" style={{ fontSize: "1.25rem" }}>
                  {formatRupiah(existing.amount)}
                </span>
                <Badge variant="outline">menunggu jawaban</Badge>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      <form className="stack-lg" onSubmit={(event) => event.preventDefault()}>
        <Card className="card--pad">
          <div className="row--between mb-12">
            <h2 style={{ fontSize: "0.9375rem" }}>Buat tawaran baru</h2>
            <span className="points-pill">
              <Icon name="star-fill" /> +{job.points} poin
            </span>
          </div>
          <div className="row--between small">
            <span className="muted">Harga saat ini</span>
            <strong>{formatRupiah(job.price)}</strong>
          </div>
          <div className="field mt-12">
            <label className="label" htmlFor="offerAmount">
              Nominal tawaranmu <span className="opt">batas ±50%</span>
            </label>
            <div className="input-group">
              <span
                className="strong"
                style={{
                  position: "absolute",
                  left: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--muted)",
                }}
              >
                Rp
              </span>
              <input
                className="input"
                id="offerAmount"
                type="number"
                inputMode="numeric"
                value={amount}
                min={min}
                max={max}
                step={1_000}
                onChange={(event) => setAmount(Number(event.target.value))}
                style={{
                  paddingLeft: 42,
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: "1.125rem",
                }}
              />
            </div>
            <span className="field-hint">
              <Icon name="info" /> Rentang diperbolehkan: {formatRupiah(min)} – {formatRupiah(max)}
            </span>
          </div>
          <div className="chip-row mt-8">
            <button
              type="button"
              className="chip"
              onClick={() => setAmount(Math.min(max, amount + 5_000))}
            >
              +Rp5.000
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => setAmount(Math.min(max, amount + 10_000))}
            >
              +Rp10.000
            </button>
            <button type="button" className="chip" onClick={() => setAmount(job.price)}>
              Harga awal
            </button>
          </div>
          <div className="field mt-16">
            <label className="label" htmlFor="offerReason">
              Alasan singkat <span className="opt">opsional</span>
            </label>
            <div className="textarea-wrap">
              <textarea
                className="textarea"
                id="offerReason"
                maxLength={280}
                style={{ minHeight: 96 }}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Contoh: karena naik tangga ke lantai 3 tanpa lift."
              />
              <span className="char-count">{message.length}/280</span>
            </div>
          </div>
        </Card>

        <div className="notice notice--info">
          <Icon name="info" />
          <span>
            Maksimal 3 putaran tawar-menawar. Tawaran yang diterima langsung mengunci dana Requester
            di escrow.
          </span>
        </div>

        <Card className="card--pad">
          <div className="row--between">
            <span className="small muted">Dana setelah diterima</span>
            <span className="strong" style={{ color: "var(--success)" }}>
              {formatRupiah(amount)} di escrow
            </span>
          </div>
          <div className="progress mt-8">
            <span style={{ width: "80%", background: "var(--success)" }} />
          </div>
          <p className="tiny mt-8">
            Requester perlu menyetujui tawaran ini sebelum kamu bisa check-in.
          </p>
        </Card>
      </form>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <Button asChild variant="ghost" size="lg">
            <Link href={`/tugas/${id}`}>Batal</Link>
          </Button>
          <Button size="lg" className="grow" onClick={submit} disabled={busy}>
            <Icon name="send" /> {busy ? "Mengirim…" : "Kirim Tawaran"}
          </Button>
        </div>
      </div>
    </>
  );
}
