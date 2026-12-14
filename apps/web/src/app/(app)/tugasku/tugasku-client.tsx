"use client";

import { Avatar, Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";
import { useSingleFlight } from "@/lib/use-single-flight";

const CATEGORY_ICON: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  perbaikan: "tool",
  kurir: "navigation",
  lainnya: "clipboard",
};

function statusLabel(job: Job) {
  if (job.role === "requester" && job.status === "open")
    return { label: "Menunggu klaim", variant: "warning" as const };
  if (job.status === "open") return { label: "Dibuka", variant: "warning" as const };
  if (job.status === "claimed" || job.status === "funded")
    return { label: "Disepakati", variant: "success" as const };
  if (job.status === "in_progress") return { label: "Dikerjakan", variant: "info" as const };
  if (job.status === "submitted") return { label: "Dikirim", variant: "success" as const };
  if (job.status === "completed") return { label: "Selesai", variant: "success" as const };
  if (job.status === "disputed") return { label: "Sengketa", variant: "danger" as const };
  if (job.status === "cancelled") return { label: "Dibatalkan", variant: "outline" as const };
  return { label: job.status, variant: "outline" as const };
}

export function TugaskuClient() {
  const { state, cancelJob } = useDemo();
  const [role, setRole] = useState<"requester" | "solver">("requester");
  const [status, setStatus] = useState("aktif");
  const [cancelTarget, setCancelTarget] = useState<Job | null>(null);
  const { pending: cancelling, run: runCancel } = useSingleFlight();

  const requester = useMemo(
    () => state.mine.filter((job) => job.role === "requester"),
    [state.mine],
  );
  const solver = useMemo(() => state.mine.filter((job) => job.role === "solver"), [state.mine]);
  const pool = role === "requester" ? requester : solver;
  const active = pool.filter((job) => !["completed", "cancelled"].includes(job.status));
  const completed = pool.filter((job) => job.status === "completed");
  const cancelled = pool.filter((job) => job.status === "cancelled");
  const shown = status === "aktif" ? active : status === "selesai" ? completed : cancelled;
  const escrow = Math.max(
    0,
    active.reduce((sum, job) => sum + (job.status === "open" ? 0 : job.price), 0),
  );

  async function confirmCancel() {
    if (!cancelTarget) return;
    const targetId = cancelTarget.id;
    await runCancel(async () => {
      try {
        await cancelJob(targetId);
        toast.success("Tugas dibatalkan. Dana escrow dikembalikan sesuai ketentuan.");
        setCancelTarget(null);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });
  }

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Tugasku</div>
          <div className="topbar-sub">Kelola tugas yang kamu buat dan kerjakan</div>
        </div>
        <div className="row gap-8">
          <Link className="balance-chip" href="/dompet">
            <Icon name="wallet" /> <span>{formatRupiah(state.balance)}</span>
          </Link>
          <Link className="icon-btn" href="/notifikasi" aria-label="Notifikasi">
            <Icon name="bell" />
          </Link>
        </div>
      </div>

      <div className="segmented mb-16" role="tablist" aria-label="Peran">
        <button
          type="button"
          role="tab"
          aria-selected={role === "requester"}
          className={role === "requester" ? "is-active" : ""}
          onClick={() => {
            setRole("requester");
            setStatus("aktif");
          }}
        >
          <Icon name="user" /> Sebagai Requester
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === "solver"}
          className={role === "solver" ? "is-active" : ""}
          onClick={() => {
            setRole("solver");
            setStatus("aktif");
          }}
        >
          <Icon name="package" /> Sebagai Solver
        </button>
      </div>

      <div className="tabs mb-16" role="tablist" aria-label="Status tugas">
        <button
          type="button"
          role="tab"
          aria-selected={status === "aktif"}
          className={`tab${status === "aktif" ? " is-active" : ""}`}
          onClick={() => setStatus("aktif")}
        >
          Aktif <span className="count">{active.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={status === "selesai"}
          className={`tab${status === "selesai" ? " is-active" : ""}`}
          onClick={() => setStatus("selesai")}
        >
          Selesai <span className="count">{completed.length}</span>
        </button>
        {role === "requester" ? (
          <button
            type="button"
            role="tab"
            aria-selected={status === "batal"}
            className={`tab${status === "batal" ? " is-active" : ""}`}
            onClick={() => setStatus("batal")}
          >
            Dibatalkan
          </button>
        ) : null}
      </div>

      {shown.length === 0 ? (
        <Card className="empty">
          <div className="empty-icon">
            <Icon
              name={status === "selesai" ? "check-circle" : status === "batal" ? "x" : "clipboard"}
            />
          </div>
          <h3>
            {status === "aktif"
              ? "Belum ada tugas aktif"
              : status === "selesai"
                ? "Belum ada tugas selesai"
                : "Belum ada tugas dibatalkan"}
          </h3>
          <p>
            {status === "batal"
              ? "Pembatalan sebelum check-in mengembalikan dana penuh ke saldo."
              : role === "requester"
                ? "Posting kebutuhanmu dan temukan Solver terdekat."
                : "Ambil tugas di beranda untuk mulai mengerjakan."}
          </p>
          <Button asChild className="mt-12">
            <Link href={role === "requester" ? "/tugas/baru" : "/beranda"}>
              <Icon name={role === "requester" ? "plus" : "search"} />
              {role === "requester" ? "Posting tugas" : "Cari tugas"}
            </Link>
          </Button>
        </Card>
      ) : (
        <div className={role === "requester" && status === "aktif" ? "grid-2" : "stack"}>
          <div className="stack">
            {shown.map((job) => {
              const badge = statusLabel(job);
              const isOpen = job.status === "open";
              const canCheckIn =
                job.mode === "offline" &&
                job.status === "in_progress" &&
                state.checkIn?.jobId !== job.id;
              const actionHref =
                job.status === "completed"
                  ? `/tugas/${job.id}/selesai`
                  : job.status === "submitted"
                    ? `/tugas/${job.id}/tinjau`
                    : job.status === "disputed"
                      ? `/tugas/${job.id}/sengketa`
                      : canCheckIn
                        ? `/tugas/${job.id}/checkin`
                        : job.status === "open"
                          ? `/tugas/${job.id}`
                          : `/tugas/${job.id}/kerjakan`;

              if (job.status === "completed") {
                return (
                  <Card className="card--pad" key={job.id}>
                    <div className="row--between">
                      <div className="row gap-10">
                        <span
                          className="job-icon"
                          style={{
                            background: "var(--success-container)",
                            color: "var(--success)",
                          }}
                        >
                          <Icon name="check-circle" />
                        </span>
                        <div>
                          <div className="strong" style={{ fontSize: "0.875rem" }}>
                            {job.title}
                          </div>
                          <div className="tiny">
                            {job.completedAt ?? "Selesai"} • {formatRupiah(job.price)}
                          </div>
                        </div>
                      </div>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/tugas/${job.id}/selesai`}>
                          {job.role === "requester" ? "Beri rating" : "Ringkasan"}
                        </Link>
                      </Button>
                    </div>
                  </Card>
                );
              }

              return (
                <Card className="job-card" key={job.id}>
                  <div className="job-top">
                    <Badge variant={badge.variant} dot>
                      {badge.label}
                    </Badge>
                    <Badge variant="success" icon="shield-check">
                      Escrow Aman
                    </Badge>
                    <span className="tiny">{job.postedAt}</span>
                  </div>
                  <div className="job-title-row">
                    <span className={`job-icon${job.status === "open" ? " job-icon--amber" : ""}`}>
                      <Icon name={CATEGORY_ICON[job.category] ?? "package"} />
                    </span>
                    <div>
                      <div className="job-title">{job.title}</div>
                      <div className="job-sub">
                        {job.role === "requester"
                          ? `Solver: ${
                              job.solver?.name ?? (job.status === "open" ? "belum ada" : "Solver")
                            } • ${job.area || "—"}`
                          : `Requester: ${job.poster.name} • ± ${job.distanceM} m`}
                      </div>
                    </div>
                  </div>
                  <div className="row--between">
                    <div className="user-inline">
                      <Avatar size="sm" variant={job.role === "requester" ? "teal" : "gold"}>
                        {job.role === "requester" ? state.profile.initials : job.poster.initials}
                      </Avatar>
                      <span className="u-name">
                        {job.role === "requester" ? state.profile.name : job.poster.name}
                      </span>
                      <span className="rating-inline">
                        <Icon name="star-fill" />{" "}
                        {(job.role === "requester"
                          ? state.profile.rating
                          : job.poster.rating
                        ).toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="price">{formatRupiah(job.price)}</div>
                  </div>
                  <div className="row gap-8">
                    {job.status === "open" ? (
                      <Button variant="outline" size="sm" onClick={() => setCancelTarget(job)}>
                        Batalkan
                      </Button>
                    ) : null}
                    {job.role === "solver" && job.status === "in_progress" && canCheckIn ? (
                      <Button asChild size="sm" className="grow">
                        <Link href={`/tugas/${job.id}/checkin`}>
                          <Icon name="my-location" /> Check-in sekarang
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild size="sm" className={job.status === "open" ? "" : "grow"}>
                        <Link href={actionHref}>
                          <Icon name={isOpen ? "search" : "clipboard"} />
                          {isOpen ? "Lihat feed" : "Buka Tugas"}
                        </Link>
                      </Button>
                    )}
                    {job.role === "solver" ? (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/tugas/${job.id}/chat`}>
                          <Icon name="send" /> Chat
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>

          {role === "requester" && status === "aktif" ? (
            <aside className="stack sticky-col">
              <Card className="card--pad">
                <div className="card-head">
                  <h2>Status escrow</h2>
                  <Badge variant="success">Aman</Badge>
                </div>
                <div className="row--between small">
                  <span className="muted">Terkunci</span>
                  <strong>{formatRupiah(escrow)}</strong>
                </div>
                <div className="row--between small mt-4">
                  <span className="muted">Saldo tersedia</span>
                  <strong>{formatRupiah(state.balance)}</strong>
                </div>
                <div className="progress mt-12">
                  <span style={{ width: escrow > 0 ? "42%" : "0%" }} />
                </div>
                <p className="tiny mt-8">
                  Dana cair otomatis 24 jam setelah bukti dikirim bila tidak ada respons.
                </p>
              </Card>
              <Card className="card--soft card--pad">
                <div className="row gap-8 mb-8">
                  <span style={{ color: "var(--primary-ink)" }}>
                    <Icon name="help" />
                  </span>
                  <span className="strong" style={{ fontSize: "0.875rem" }}>
                    Butuh bantuan?
                  </span>
                </div>
                <p className="tiny" style={{ color: "var(--on-primary-soft)" }}>
                  Jika pekerjaan tidak sesuai, minta revisi sebelum konfirmasi.
                </p>
                <Button asChild variant="outline" size="sm" className="mt-8">
                  <Link href={`/tugas/${active[0]?.id ?? "job-kulkas"}/sengketa`}>
                    Pusat sengketa
                  </Link>
                </Button>
              </Card>
            </aside>
          ) : null}
        </div>
      )}

      {cancelTarget ? (
        <div className="sheet-backdrop">
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="row--between mb-8">
              <h2 id="cancel-title" style={{ fontSize: "1.1875rem" }}>
                Batalkan Tugas?
              </h2>
              <button
                type="button"
                className="icon-btn icon-btn--plain"
                onClick={() => setCancelTarget(null)}
                aria-label="Tutup"
              >
                <Icon name="x" />
              </button>
            </div>
            <p className="small muted">
              Tindakan ini tidak bisa diurungkan. Berikut konsekuensinya:
            </p>
            <div className="stack-sm mt-12">
              <div className="row gap-8">
                <Badge variant="success">
                  <Icon name="check" />
                </Badge>
                <span className="small">
                  <strong>Sebelum check-in:</strong> refund penuh {formatRupiah(cancelTarget.price)}
                </span>
              </div>
              <div className="row gap-8">
                <Badge variant="warning">
                  <Icon name="warning" />
                </Badge>
                <span className="small">
                  <strong>Sudah check-in:</strong> kompensasi 20% (maks Rp15.000) untuk Solver.
                </span>
              </div>
            </div>
            <div className="notice notice--warning mt-16" style={{ fontSize: "0.7812rem" }}>
              <Icon name="info" />
              <span>
                Pembatalan berulang dapat menurunkan reputasi akun dan memicu pembatasan sementara.
              </span>
            </div>
            <div className="row gap-8 mt-20">
              <Button
                variant="outline"
                size="lg"
                className="grow"
                onClick={() => setCancelTarget(null)}
              >
                Jangan batalkan
              </Button>
              <Button
                variant="danger"
                size="lg"
                className="grow"
                onClick={confirmCancel}
                disabled={cancelling}
              >
                {cancelling ? "Membatalkan…" : "Konfirmasi"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
