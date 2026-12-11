"use client";

import { Badge, Button, Card, Icon, type Step, Stepper } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import type { Job } from "@/lib/types";

function stepsFor(job: Job): Step[] {
  const order = ["open", "claimed", "in_progress", "submitted", "completed"];
  const index = order.indexOf(job.status === "disputed" ? "submitted" : job.status);
  return ["Dibuka", "Disepakati", "Dikerjakan", "Dikirim", "Selesai"].map((label, i) => ({
    label,
    done: job.status === "completed" ? true : i < index,
    active: job.status === "completed" ? i === 4 : i === index,
  }));
}

export function KerjakanClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { getJob, toggleChecklist, uploadProof, submitProof } = useDemo();
  const job = getJob(id);
  const [mode, setMode] = useState<"offline" | "online">(job?.mode ?? "offline");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (job?.mode) setMode(job.mode);
  }, [job?.mode]);

  const doneCount = job?.checklist.filter((item) => item.done).length ?? 0;
  const allDone = Boolean(job && job.checklist.length > 0 && doneCount === job.checklist.length);
  const photos = job?.proofPhotos ?? [];
  const canSubmit = allDone && photos.length > 0;
  const progress = job?.checklist.length ? Math.round((doneCount / job.checklist.length) * 100) : 0;
  const steps = useMemo(() => (job ? stepsFor(job) : []), [job]);

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="clipboard" />
        </div>
        <h3>Tugas tidak ditemukan</h3>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali</Link>
        </Button>
      </Card>
    );
  }

  if (job.role !== "solver") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Bukan tugasmu</h3>
        <p>Hanya solver yang mengambil tugas ini yang bisa membuka halaman kerja.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/chat`}>Kembali ke chat</Link>
        </Button>
      </Card>
    );
  }

  const status = job.status;
  const workable = status === "funded" || status === "in_progress";
  const readOnly = !workable;

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      await uploadProof(id, file);
      toast.success(`${file.name} berhasil diunggah.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function submit() {
    if (!canSubmit || busy) {
      if (!canSubmit) toast.error("Centang semua checklist dan unggah minimal satu bukti.");
      return;
    }
    setBusy(true);
    try {
      await submitProof(id);
      toast.success("Bukti terkirim. Menunggu konfirmasi Requester.");
      router.push(`/tugas/${id}/tinjau`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const offlinePanel = (
    <div className="stack">
      <Card className="card--pad">
        <div className="card-head">
          <h2>Checklist selesai</h2>
          <Badge variant="primary">
            {doneCount}/{job.checklist.length} selesai
          </Badge>
        </div>
        <ul className="checklist">
          {job.checklist.map((item) => (
            <li
              key={item.id}
              className={item.done ? "is-checked" : undefined}
              onClick={() => {
                if (readOnly) return;
                toggleChecklist(id, item.id);
              }}
              style={{ cursor: readOnly ? "default" : "pointer" }}
            >
              <span className="check-box">
                <Icon name="check" />
              </span>
              <span className="check-label">{item.label}</span>
            </li>
          ))}
        </ul>
        <div className="progress mt-12">
          <span style={{ width: `${progress}%` }} />
        </div>
      </Card>

      <Card className="card--pad">
        <div className="card-head">
          <h2>Foto bukti pekerjaan</h2>
          <Badge variant="warning" icon="camera">
            Wajib min. 1
          </Badge>
        </div>
        <label
          className="camera-box"
          style={{ width: "100%", cursor: readOnly ? "default" : "pointer" }}
        >
          <input type="file" accept="image/*" hidden disabled={readOnly} onChange={handleUpload} />
          <span className="cam-ico">
            <Icon name="camera" />
          </span>
          <span className="strong" style={{ color: "var(--text)", fontSize: 14.5 }}>
            Ambil Foto Bukti
          </span>
          <span className="tiny">Harus diambil langsung dari kamera (tidak bisa dari galeri)</span>
        </label>

        {photos.map((photo) => (
          <div className="upload-file mt-12" key={photo}>
            <span className="file-ico">
              <Icon name="image" />
            </span>
            <div className="grow">
              <div className="row--between">
                <span
                  className="small strong"
                  title={photo}
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: 170,
                  }}
                >
                  {photo}
                </span>
                <Badge variant="success">Terkirim</Badge>
              </div>
              <div className="progress progress--success mt-4">
                <span style={{ width: "100%" }} />
              </div>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );

  const onlinePanel = (
    <Card className="card--pad">
      <div className="card-head">
        <h2>Hasil Tugas Online</h2>
        <Badge variant="info" icon="bolt">
          Online
        </Badge>
      </div>
      <p className="small muted mb-12">
        Unggah file final. Solver online tidak memerlukan check-in GPS.
      </p>
      <label
        className="camera-box"
        style={{ width: "100%", cursor: readOnly ? "default" : "pointer" }}
      >
        <input type="file" hidden disabled={readOnly} onChange={handleUpload} />
        <span className="cam-ico">
          <Icon name="upload-file" />
        </span>
        <span className="strong" style={{ color: "var(--text)", fontSize: 14.5 }}>
          Pilih atau seret file ke sini
        </span>
        <span className="tiny">Maks 25 MB • PDF, gambar, dokumen, zip, video</span>
      </label>
      {photos.map((photo) => (
        <div className="upload-file mt-12" key={photo}>
          <span className="file-ico">
            <Icon name="package" />
          </span>
          <div className="grow">
            <div className="row--between">
              <span className="small strong">{photo}</span>
              <Badge variant="success">Terkirim</Badge>
            </div>
            <div className="progress progress--success mt-4">
              <span style={{ width: "100%" }} />
            </div>
          </div>
        </div>
      ))}
      <div className="notice notice--info mt-12" style={{ fontSize: 12.5 }}>
        <Icon name="lock" />
        <span>Pratinjau hasil kerja diberi watermark sampai Requester mengonfirmasi.</span>
      </div>
    </Card>
  );

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href={`/tugas/${id}/chat`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: 18 }}>
              Kerjakan Tugas
            </div>
            <div className="topbar-sub">Centang checklist dan unggah bukti</div>
          </div>
        </div>
        <Badge variant={status === "submitted" ? "success" : "info"} dot>
          {status === "submitted" ? "Dikirim" : status === "completed" ? "Selesai" : "Dikerjakan"}
        </Badge>
      </div>

      <Stepper compact steps={steps} />

      {readOnly ? (
        <div className="notice notice--success mt-16 mb-16">
          <Icon name="check-circle" />
          <span>
            {status === "completed"
              ? "Tugas ini sudah selesai."
              : status === "disputed"
                ? "Tugas ini sedang dalam sengketa."
                : status === "submitted"
                  ? "Bukti sudah dikirim dan sedang menunggu konfirmasi Requester."
                  : "Tugas ini belum aktif atau sudah berakhir, jadi belum bisa dikerjakan."}
          </span>
        </div>
      ) : null}

      <div className="segmented mb-16" role="tablist" aria-label="Varian tugas">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "offline"}
          className={mode === "offline" ? "is-active" : ""}
          onClick={() => setMode("offline")}
        >
          <Icon name="map-pin" /> Tugas Offline
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "online"}
          className={mode === "online" ? "is-active" : ""}
          onClick={() => setMode("online")}
        >
          <Icon name="bolt" /> Varian Online
        </button>
      </div>

      {mode === "offline" ? offlinePanel : onlinePanel}

      <div className="notice notice--neutral mt-16">
        <Icon name="info" />
        <span>
          Tombol kirim aktif setelah semua checklist dicentang dan minimal satu bukti berhasil
          diunggah.
        </span>
      </div>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <Button asChild variant="outline" size="icon" aria-label="Kembali">
            <Link href={`/tugas/${id}/chat`}>
              <Icon name="arrow-left" />
            </Link>
          </Button>
          {status === "submitted" || status === "disputed" ? (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/tinjau`}>
                <Icon name="eye" /> Tinjau Bukti
              </Link>
            </Button>
          ) : status === "completed" ? (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/selesai`}>
                <Icon name="check-circle" /> Ringkasan
              </Link>
            </Button>
          ) : (
            <Button size="lg" className="grow" onClick={submit} disabled={!canSubmit || busy}>
              <Icon name="upload" /> {busy ? "Mengirim…" : "Kirim untuk Dikonfirmasi"}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
