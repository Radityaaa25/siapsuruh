"use client";

import { Badge, Button, Card, Icon, type Step, Stepper } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { SosActions } from "@/components/safety-actions";
import type { Job } from "@/lib/types";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";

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
  const { toggleChecklist, uploadProof, submitProofLink, submitProof } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const [busy, setBusy] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

  const doneCount = job?.checklist.filter((item) => item.done).length ?? 0;
  const allDone = Boolean(job && job.checklist.length > 0 && doneCount === job.checklist.length);
  const photos = job?.proofPhotos ?? [];
  const destination = job?.stops?.find((stop) => stop.kind === "destination");
  const destinationProofs = destination
    ? (job?.proofs ?? []).filter((proof) => proof.stopId === destination.id)
    : [];
  const destinationDone = !destination || destinationProofs.length > 0;
  const canSubmit = allDone && photos.length > 0 && destinationDone;
  const progress = job?.checklist.length ? Math.round((doneCount / job.checklist.length) * 100) : 0;
  const steps = useMemo(() => (job ? stepsFor(job) : []), [job]);

  if (!job && loading) return <JobPageLoading />;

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

  if (job.role !== "solver" && job.role !== "requester") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Bukan tugasmu</h3>
        <p>Hanya Solver pengerja dan Requester pemilik tugas yang bisa membuka halaman ini.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/chat`}>Kembali ke chat</Link>
        </Button>
      </Card>
    );
  }

  const isRequester = job.role === "requester";
  const status = job.status;
  const workable = status === "funded" || status === "in_progress";
  const readOnly = isRequester || !workable;
  const jobMode = job.mode;

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>, stopId?: string) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      await uploadProof(id, file, stopId);
      toast.success(`${file.name} berhasil diunggah.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function handleLink() {
    if (linkBusy) return;
    const url = linkInput.trim();
    if (!url) return;
    setLinkBusy(true);
    try {
      await submitProofLink(id, url);
      toast.success("Link bukti tersimpan.");
      setLinkInput("");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLinkBusy(false);
    }
  }

  async function submit() {
    if (isRequester) return;
    if (!canSubmit || busy) {
      if (!allDone) toast.error("Centang semua checklist dulu.");
      else if (!photos.length) toast.error("Unggah minimal satu bukti pekerjaan.");
      else if (!destinationDone) toast.error("Unggah bukti foto saat tiba di titik tujuan.");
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
      <SosActions jobId={id} title={job.title} />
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
          <span className="strong" style={{ color: "var(--text)", fontSize: "0.9062rem" }}>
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

      {destination ? (
        <Card className="card--pad">
          <div className="card-head">
            <h2>Bukti tiba di tujuan</h2>
            <Badge variant={destinationDone ? "success" : "warning"} icon="map-pin">
              {destinationDone ? "Terkirim" : "Wajib"}
            </Badge>
          </div>
          <p className="small muted">
            Titik tujuan: <strong>{destination.label}</strong>
            {destination.area ? ` · ${destination.area}` : ""}
          </p>
          {destination.address ? (
            <p className="tiny muted mt-4">{destination.address}</p>
          ) : (
            <p className="tiny muted mt-4">Alamat lengkap dibuka setelah kesepakatan.</p>
          )}
          <label
            className="camera-box mt-12"
            style={{ width: "100%", cursor: readOnly ? "default" : "pointer" }}
          >
            <input
              type="file"
              accept="image/*"
              hidden
              disabled={readOnly}
              onChange={(event) => handleUpload(event, destination.id)}
            />
            <span className="cam-ico">
              <Icon name="camera" />
            </span>
            <span className="strong" style={{ color: "var(--text)", fontSize: "0.9062rem" }}>
              Foto saat tiba di tujuan
            </span>
            <span className="tiny">Wajib untuk tugas dengan rute dua lokasi.</span>
          </label>
          {destinationProofs.map((proof) => (
            <div className="upload-file mt-12" key={proof.label}>
              <span className="file-ico">
                <Icon name="image" />
              </span>
              <div className="grow">
                <div className="row--between">
                  <span className="small strong">{proof.label}</span>
                  <Badge variant="success">Terkirim</Badge>
                </div>
              </div>
            </div>
          ))}
        </Card>
      ) : null}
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
        <input type="file" accept="image/*" hidden disabled={readOnly} onChange={handleUpload} />
        <span className="cam-ico">
          <Icon name="upload-file" />
        </span>
        <span className="strong" style={{ color: "var(--text)", fontSize: "0.9062rem" }}>
          Pilih file gambar hasil kerja
        </span>
        <span className="tiny">
          JPG/PNG/WebP, otomatis dikompres. File lain/besar → kirim link.
        </span>
      </label>
      {!readOnly ? (
        <div className="mt-12">
          <label className="label" htmlFor="proofLink">
            Atau kirim link (Drive/GitHub/Dropbox)
          </label>
          <div className="row gap-8">
            <input
              id="proofLink"
              className="input grow"
              inputMode="url"
              placeholder="https://drive.google.com/..."
              value={linkInput}
              onChange={(event) => setLinkInput(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleLink}
              disabled={linkBusy || !linkInput.trim()}
            >
              <Icon name="link" /> {linkBusy ? "Menyimpan…" : "Kirim"}
            </Button>
          </div>
          <p className="tiny mt-4">
            Untuk file lebih dari 25 MB atau tipe non-gambar, unggah ke Drive/GitHub lalu tempel
            link.
          </p>
        </div>
      ) : null}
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
      <div className="notice notice--info mt-12" style={{ fontSize: "0.7812rem" }}>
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
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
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

      {jobMode === "offline" ? offlinePanel : onlinePanel}

      <div className="notice notice--neutral mt-16">
        <Icon name="info" />
        <span>
          Tombol kirim aktif setelah semua checklist dicentang, minimal satu bukti berhasil
          diunggah, dan bukti tiba di tujuan untuk tugas rute dua lokasi.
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
          ) : isRequester ? (
            <Button asChild size="lg" className="grow">
              <Link href={`/tugas/${id}/chat`}>
                <Icon name="message" /> Buka Chat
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
