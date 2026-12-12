"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";

const REASONS = [
  {
    id: "hasil-tidak-sesuai",
    title: "Hasil pekerjaan belum sesuai checklist",
    sub: "Ada item checklist yang belum dikerjakan",
  },
  {
    id: "pengerja-tidak-datang",
    title: "Solver tidak datang setelah check-in",
    sub: "Solver berhenti merespons",
  },
  {
    id: "peminta-tidak-merespons",
    title: "Requester tidak merespons revisi",
    sub: "Revisi wajar tidak ditanggapi",
  },
  { id: "lainnya", title: "Lainnya", sub: "Jelaskan di kronologi di bawah" },
] as const;

export function SengketaClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { openDispute } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"]>("hasil-tidak-sesuai");
  const [chronology, setChronology] = useState(job?.dispute?.chronology ?? "");
  const [busy, setBusy] = useState(false);

  if (!job && loading) return <JobPageLoading />;

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="gavel" />
        </div>
        <h3>Tugas tidak ditemukan</h3>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali</Link>
        </Button>
      </Card>
    );
  }

  if (job.role !== "requester") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="gavel" />
        </div>
        <h3>Sengketa hanya bisa dibuka Requester</h3>
        <p>Solver bisa menanggapi lewat chat. Bila perlu, hubungi admin.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/chat`}>Buka Chat</Link>
        </Button>
      </Card>
    );
  }

  const existing = job.dispute;
  const canSubmit = job.status === "submitted";

  async function submit() {
    if (busy) return;
    if (chronology.trim().length < 20) {
      toast.error("Kronologi minimal 20 karakter agar admin bisa meninjau.");
      return;
    }
    setBusy(true);
    try {
      await openDispute(id, reason, chronology.trim());
      toast.success("Laporan sengketa dikirim. Admin akan meninjau dalam 1×24 jam.");
      router.push("/tugasku");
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
          <Link className="icon-btn" href={`/tugas/${id}/tinjau`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: 18 }}>
              Pusat Sengketa
            </div>
            <div className="topbar-sub">Admin akan meninjau bukti dari kedua pihak</div>
          </div>
        </div>
        <Badge variant="danger" icon="gavel">
          Sengketa
        </Badge>
      </div>

      <div className="notice notice--danger mb-16">
        <Icon name="lock" />
        <span>
          <strong>Dana tertahan ({formatRupiah(job.price)})</strong> di escrow selama proses
          tinjauan admin. Kedua pihak tetap bisa mengunggah bukti.
        </span>
      </div>

      {existing ? (
        <div className="notice notice--info mb-16">
          <Icon name="clock" />
          <span>
            Sengketa sudah diajukan dan sedang berstatus {existing.status}. Kamu tetap bisa
            melengkapi kronologi.
          </span>
        </div>
      ) : null}

      <Card className="card--pad mb-16">
        <div className="card-head">
          <h2>Alasan sengketa</h2>
          <Badge variant="warning">wajib satu</Badge>
        </div>
        <div className="choice-list">
          {REASONS.map((item) => (
            <label className="choice" key={item.id}>
              <input
                type="radio"
                name="reason"
                checked={reason === item.id}
                onChange={() => setReason(item.id)}
              />
              <div>
                <div className="c-title">{item.title}</div>
                <div className="c-sub">{item.sub}</div>
              </div>
            </label>
          ))}
        </div>
      </Card>

      <Card className="card--pad mb-16">
        <div className="field">
          <label className="label" htmlFor="chronology">
            Kronologi singkat
          </label>
          <div className="textarea-wrap">
            <textarea
              className="textarea"
              id="chronology"
              maxLength={1000}
              value={chronology}
              onChange={(event) => setChronology(event.target.value)}
              placeholder="Ceritakan urutan kejadian secara singkat dan jelas…"
              required
            />
            <span className="char-count">{chronology.length}/1000</span>
          </div>
          <span className="field-hint">
            <Icon name="info" /> Sertakan waktu dan kondisi yang relevan. Jangan bagikan data
            pribadi sensitif.
          </span>
        </div>
      </Card>

      <div className="grid-2--even mb-16">
        <Card className="card--pad">
          <div className="card-head">
            <h2 style={{ fontSize: 14 }}>Bukti Requester</h2>
            <Badge variant="outline">Milikmu</Badge>
          </div>
          <button
            type="button"
            className="camera-box"
            style={{ minHeight: 110, width: "100%" }}
            onClick={() => toast.info("Unggah bukti dari galeri (maks 3 foto).")}
          >
            <span className="cam-ico" style={{ width: 44, height: 44 }}>
              <Icon name="upload" className="icon--sm" />
            </span>
            <span className="small strong" style={{ color: "var(--text)" }}>
              Tambah bukti
            </span>
            <span className="tiny">Foto / screenshot</span>
          </button>
        </Card>
        <Card className="card--pad">
          <div className="card-head">
            <h2 style={{ fontSize: 14 }}>Bukti Solver</h2>
            <Badge variant="outline">Dari {job.solver?.name ?? "Solver"}</Badge>
          </div>
          <div className="photo-thumb" style={{ minHeight: 110 }}>
            <Icon name="image" className="icon--lg" />
          </div>
        </Card>
      </div>

      <Card className="card--pad">
        <div className="card-head">
          <h2>Kemungkinan keputusan admin</h2>
          <Badge variant="outline">Transparan</Badge>
        </div>
        <div className="stack-sm">
          <div className="row--between">
            <span className="small">
              <strong>Release</strong> penuh 100% ke Solver
            </span>
            <strong className="small">{formatRupiah(job.price)}</strong>
          </div>
          <div className="row--between">
            <span className="small">
              <strong>Refund</strong> penuh 100% ke Requester
            </span>
            <strong className="small">{formatRupiah(job.price)}</strong>
          </div>
          <div className="row--between">
            <span className="small">
              <strong>Split</strong> 60% Solver • 40% Requester
            </span>
            <strong className="small">
              {formatRupiah(Math.round(job.price * 0.6))} /{" "}
              {formatRupiah(Math.round(job.price * 0.4))}
            </strong>
          </div>
        </div>
        <div className="notice notice--neutral mt-12" style={{ fontSize: 12.5 }}>
          <Icon name="scale" />
          <span>
            Keputusan mengikuti bukti dan checklist. Semua aksi admin tercatat di audit log yang
            tidak bisa diubah.
          </span>
        </div>
      </Card>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <Button asChild variant="ghost" size="lg">
            <Link href={`/tugas/${id}/tinjau`}>Batal</Link>
          </Button>
          <Button
            variant="danger"
            size="lg"
            className="grow"
            onClick={submit}
            disabled={!canSubmit || busy}
          >
            <Icon name="gavel" />{" "}
            {busy ? "Mengirim…" : existing ? "Perbarui Laporan" : "Kirim Laporan Sengketa"}
          </Button>
        </div>
      </div>
    </>
  );
}
