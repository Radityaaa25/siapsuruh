"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { SosActions } from "@/components/safety-actions";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";
import { useUserLocation } from "@/lib/use-user-location";

export function CheckinClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { checkIn } = useDemo();
  const { requestGps } = useUserLocation();
  const { job, loading: jobLoading } = useEnsureJob(id);
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  if (!job && jobLoading) return <JobPageLoading />;

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="map-pin" />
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
        <h3>Hanya untuk Solver</h3>
        <p>Hanya Solver yang mengambil tugas ini yang bisa melakukan check-in.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/chat`}>Kembali ke chat</Link>
        </Button>
      </Card>
    );
  }

  if (job.mode !== "offline") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="bolt" />
        </div>
        <h3>Tugas online tanpa check-in</h3>
        <p>Tugas online tidak memerlukan check-in lokasi. Langsung kerjakan tugasnya.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}/kerjakan`}>Buka Pekerjaan</Link>
        </Button>
      </Card>
    );
  }

  if (job.status !== "funded" && job.status !== "in_progress") {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Belum bisa check-in</h3>
        <p>Check-in aktif setelah pembayaran escrow terkunci. Status: {job.status}.</p>
        <Button asChild className="mt-12">
          <Link href={`/tugas/${id}`}>Kembali ke tugas</Link>
        </Button>
      </Card>
    );
  }

  async function submit() {
    if (loading) return;
    setLoading(true);
    const gps = await requestGps();
    if (!gps.ok) {
      toast.error(gps.error);
      setLoading(false);
      return;
    }
    try {
      await checkIn(id, gps.location.lat, gps.location.lng, gps.accuracy);
      toast.success("Check-in berhasil. Kamu berada dalam radius tugas.");
      router.push(`/tugas/${id}/kerjakan`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href={`/tugas/${id}/chat`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: 18 }}>
              Check-in Lokasi
            </div>
            <div className="topbar-sub">Pastikan kamu berada di titik tugas</div>
          </div>
        </div>
        <Badge variant="success" dot>
          Siap
        </Badge>
      </div>

      <div className="mb-16">
        <SosActions jobId={id} title={job.title} />
      </div>

      <div className="map" style={{ minHeight: "38vh", marginBottom: 16 }}>
        <div className="map-pins">
          <span className="map-pin map-pin--primary" style={{ left: "50%", top: "46%" }}>
            <Icon name="map-pin" className="icon--sm" /> Lokasi tugas
          </span>
          <span className="map-pin map-pin--me" style={{ left: "43%", top: "60%" }}>
            <Icon name="my-location" className="icon--sm" />
          </span>
          <span
            style={{
              position: "absolute",
              left: "46.5%",
              top: "52%",
              width: 90,
              height: 90,
              borderRadius: "50%",
              border: "2px dashed var(--primary)",
              background: "rgba(120,164,203,.14)",
              transform: "translate(-50%,-50%)",
            }}
          />
        </div>
        <div className="map-legend">
          <Badge variant="outline" style={{ background: "#fff" }}>
            Radius 150 m
          </Badge>
        </div>
      </div>

      <Card className="card--pad mb-16">
        <div className="row gap-12">
          <span
            className="empty-icon"
            style={{
              width: 52,
              height: 52,
              margin: 0,
              background: "var(--success-container)",
              color: "var(--success)",
            }}
          >
            <Icon name="my-location" />
          </span>
          <div className="grow">
            <div className="strong" style={{ fontSize: 15 }}>
              Kamu 85 m dari lokasi
            </div>
            <div className="tiny">Akurasi GPS: ± 12 m (Baik)</div>
          </div>
          <Badge variant="success" icon="check-circle">
            Dalam jangkauan
          </Badge>
        </div>
        <div className="notice notice--success mt-12" style={{ fontSize: 12.5 }}>
          <Icon name="check-circle" />
          <span>Kamu berada dalam jangkauan check-in (maks 150 m).</span>
        </div>
      </Card>

      <Card className="card--pad mb-16">
        <div className="row gap-10">
          <span className="job-icon">
            <Icon name="map-pin" />
          </span>
          <div className="grow">
            <div className="strong" style={{ fontSize: 14.5 }}>
              {job.location}
            </div>
            <div className="tiny">{job.area}</div>
          </div>
        </div>
        <div className="divider" />
        <div className="row--between">
          <span className="small muted">Tugas</span>
          <span className="small strong right" style={{ maxWidth: "60%" }}>
            {job.title}
          </span>
        </div>
      </Card>

      <div className="stack">
        <Card className="card--danger card--pad">
          <div className="row gap-10 row--top">
            <span style={{ color: "var(--danger)" }}>
              <Icon name="warning" />
            </span>
            <div>
              <div className="strong" style={{ fontSize: 14 }}>
                Kalau terlalu jauh
              </div>
              <div className="tiny mt-4">
                “Kamu masih 320 m dari lokasi tugas. Mendekatlah dalam radius 150 m untuk check-in.”
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-8"
                onClick={() => toast.info("Lokasi diperbarui.")}
              >
                <Icon name="refresh" /> Perbarui lokasi
              </Button>
            </div>
          </div>
        </Card>
        <Card className="card--warning card--pad">
          <div className="row gap-10 row--top">
            <span style={{ color: "var(--warning)" }}>
              <Icon name="my-location" />
            </span>
            <div>
              <div className="strong" style={{ fontSize: 14 }}>
                Kalau GPS lemah
              </div>
              <div className="tiny mt-4">
                “Sinyal GPS lemah, coba di area terbuka.” Akurasi di atas 100 m tidak bisa dipakai
                check-in.
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-8"
                onClick={() => toast.info("Mencari sinyal GPS yang lebih baik…")}
              >
                <Icon name="refresh" /> Coba lagi
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <Button asChild variant="outline" size="icon" aria-label="Kembali">
            <Link href={`/tugas/${id}/chat`}>
              <Icon name="arrow-left" />
            </Link>
          </Button>
          <Button size="lg" className="grow" onClick={submit} disabled={loading}>
            <Icon name="my-location" /> {loading ? "Memverifikasi…" : "Check-in & Mulai"}
          </Button>
        </div>
      </div>
    </>
  );
}
