"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { SosActions } from "@/components/safety-actions";
import { CHECKIN_MAX_ACCURACY_M, CHECKIN_RADIUS_M, distanceToJob, formatDistance } from "@/lib/geo";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";
import { useUserLocation } from "@/lib/use-user-location";

export function CheckinClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { checkIn } = useDemo();
  const { requestGps, location, hydrated } = useUserLocation();
  const { job, loading: jobLoading } = useEnsureJob(id);
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);

  // Pakai lokasi aktif yang tersimpan sebagai perkiraan awal sebelum GPS presisi diambil.
  useEffect(() => {
    if (hydrated && location && !coords) {
      setCoords({ lat: location.lat, lng: location.lng });
    }
  }, [hydrated, location, coords]);

  async function locate() {
    if (locating) return null;
    setLocating(true);
    const gps = await requestGps();
    setLocating(false);
    if (!gps.ok) {
      toast.error(gps.error);
      return null;
    }
    setCoords({ lat: gps.location.lat, lng: gps.location.lng });
    setAccuracy(gps.accuracy);
    return gps;
  }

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
    if (loading || !job) return;
    setLoading(true);
    const gps = await locate();
    if (!gps) {
      setLoading(false);
      return;
    }
    const distance = distanceToJob({ lat: gps.location.lat, lng: gps.location.lng }, job);
    if (gps.accuracy > CHECKIN_MAX_ACCURACY_M) {
      toast.error(
        `Akurasi GPS ± ${gps.accuracy} m terlalu rendah. Cari area terbuka lalu coba lagi.`,
      );
      setLoading(false);
      return;
    }
    if (distance > CHECKIN_RADIUS_M) {
      toast.error(
        `Kamu masih ${formatDistance(distance)} dari lokasi tugas. Mendekatlah dalam radius ${CHECKIN_RADIUS_M} m.`,
      );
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

  const distance = coords ? distanceToJob(coords, job) : null;
  const inRange = distance !== null && distance <= CHECKIN_RADIUS_M;
  const accuracyOk = accuracy === null || accuracy <= CHECKIN_MAX_ACCURACY_M;

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href={`/tugas/${id}/chat`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Check-in Lokasi
            </div>
            <div className="topbar-sub">Pastikan kamu berada di titik tugas</div>
          </div>
        </div>
        <Badge variant={inRange ? "success" : "warning"} dot>
          {distance === null ? "Perlu lokasi" : inRange ? "Siap" : "Di luar radius"}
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
              background: inRange ? "var(--success-container)" : "var(--warning-container)",
              color: inRange ? "var(--success)" : "var(--warning)",
            }}
          >
            <Icon name="my-location" />
          </span>
          <div className="grow">
            <div className="strong" style={{ fontSize: "0.9375rem" }}>
              {distance === null
                ? "Ambil lokasi untuk melihat jarak"
                : `Kamu ${formatDistance(distance)} dari lokasi`}
            </div>
            <div className="tiny">
              {accuracy === null
                ? "Akurasi GPS: menunggu pembacaan presisi"
                : `Akurasi GPS: ± ${accuracy} m${accuracyOk ? " (Baik)" : " (Lemah)"}`}
            </div>
          </div>
          {distance === null ? (
            <Button variant="outline" size="sm" onClick={locate} disabled={locating}>
              <Icon name="my-location" /> {locating ? "Mencari…" : "Ambil lokasi"}
            </Button>
          ) : (
            <Badge
              variant={inRange ? "success" : "warning"}
              icon={inRange ? "check-circle" : "warning"}
            >
              {inRange ? "Dalam jangkauan" : "Terlalu jauh"}
            </Badge>
          )}
        </div>
        {distance !== null ? (
          <div
            className={`notice ${inRange ? "notice--success" : "notice--warning"} mt-12`}
            style={{ fontSize: "0.7812rem" }}
          >
            <Icon name={inRange ? "check-circle" : "warning"} />
            <span>
              {inRange
                ? `Kamu berada dalam jangkauan check-in (maks ${CHECKIN_RADIUS_M} m).`
                : `Mendekatlah dalam radius ${CHECKIN_RADIUS_M} m untuk check-in.`}
            </span>
          </div>
        ) : null}
      </Card>

      <Card className="card--pad mb-16">
        <div className="row gap-10">
          <span className="job-icon">
            <Icon name="map-pin" />
          </span>
          <div className="grow">
            <div className="strong" style={{ fontSize: "0.9062rem" }}>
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
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Kalau terlalu jauh
              </div>
              <div className="tiny mt-4">
                “Kamu masih 320 m dari lokasi tugas. Mendekatlah dalam radius 150 m untuk check-in.”
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-8"
                onClick={locate}
                disabled={locating}
              >
                <Icon name="refresh" /> {locating ? "Memperbarui…" : "Perbarui lokasi"}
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
              <div className="strong" style={{ fontSize: "0.875rem" }}>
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
                onClick={locate}
                disabled={locating}
              >
                <Icon name="refresh" /> {locating ? "Mencari…" : "Coba lagi"}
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
