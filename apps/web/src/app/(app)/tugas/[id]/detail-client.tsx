"use client";

import { Avatar, Badge, Button, Card, Icon, type Step, Stepper } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { SafetyActions } from "@/components/safety-actions";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";
import { useSingleFlight } from "@/lib/use-single-flight";

const CATEGORY_LABEL: Record<string, string> = {
  "angkut-barang": "Angkat Barang",
  "antri-belanja": "Antri & Belanja",
  desain: "Desain",
  kebersihan: "Kebersihan",
  perbaikan: "Perbaikan",
  kurir: "Kurir",
  lainnya: "Lainnya",
};

function stepsFor(job: Job): Step[] {
  const order = ["open", "claimed", "in_progress", "submitted", "completed"];
  const index = order.indexOf(job.status === "disputed" ? "submitted" : job.status);
  return ["Dibuka", "Disepakati", "Dikerjakan", "Dikirim", "Selesai"].map((label, i) => ({
    label,
    done: job.status === "completed" ? true : i < index,
    active: job.status === "completed" ? i === 4 : i === index,
  }));
}

function directionsUrl(stops?: Job["stops"]): string | null {
  if (!stops) return null;
  const points: Array<{ lat: number; lng: number }> = [];
  for (const stop of stops) {
    // Hanya titik yang alamatnya sudah terbuka (setelah kesepakatan) yang dipakai,
    // supaya koordinat tepat tidak bocor ke pengunjung lain.
    if (stop.address && typeof stop.lat === "number" && typeof stop.lng === "number") {
      points.push({ lat: stop.lat, lng: stop.lng });
    }
  }
  if (points.length < 2) return null;
  const origin = points[0];
  const destination = points[points.length - 1];
  if (!origin || !destination) return null;
  const waypoints = points.slice(1, -1);
  const params = new URLSearchParams({
    api: "1",
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    travelmode: "driving",
  });
  if (waypoints.length > 0) {
    params.set("waypoints", waypoints.map((stop) => `${stop.lat},${stop.lng}`).join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function TugasDetailClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { state, getJob, claimJob, loadJob } = useDemo();
  const job = getJob(id);
  const [loading, setLoading] = useState(false);
  const { pending: claiming, run: runClaim } = useSingleFlight();

  useEffect(() => {
    if (job || !id) return;
    let active = true;
    setLoading(true);
    loadJob(id).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [job, id, loadJob]);

  if (!job) {
    return (
      <>
        <div className="topbar">
          <div className="row gap-10">
            <Link className="icon-btn" href="/beranda" aria-label="Kembali">
              <Icon name="arrow-left" />
            </Link>
            <span className="topbar-title" style={{ fontSize: "1rem" }}>
              Detail Tugas
            </span>
          </div>
        </div>
        <Card className="empty">
          <div className="empty-icon">
            <Icon name={loading ? "clock" : "search"} />
          </div>
          <h3>{loading ? "Memuat tugas…" : "Tugas tidak ditemukan"}</h3>
          <p>
            {loading
              ? "Sedang mengambil detail tugas dari server."
              : "Tugas ini mungkin sudah dihapus, kedaluwarsa, atau tidak dibagikan untuk akun ini."}
          </p>
          {!loading && (
            <Button asChild className="mt-12">
              <Link href="/beranda">Kembali ke beranda</Link>
            </Button>
          )}
        </Card>
      </>
    );
  }

  const mine = state.mine.find((item) => item.id === job.id);
  const status = mine?.status ?? job.status;
  const routeLink = directionsUrl(job.stops);
  const isOpen = status === "open";
  const isSolver = mine?.role === "solver";
  const isRequester = job.role === "requester";
  const pendingOffer = isRequester
    ? state.offers.find((offer) => offer.jobId === job.id && offer.status === "pending")
    : undefined;
  const myOffer = !isRequester ? state.offers.find((offer) => offer.jobId === job.id) : undefined;

  const actions: Record<string, { label: string; href: string; icon: string }> = {
    in_progress: {
      label: isSolver ? "Lanjut Kerjakan" : "Lihat Progres",
      href: isSolver ? `/tugas/${job.id}/kerjakan` : `/tugas/${job.id}/chat`,
      icon: isSolver ? "play" : "message",
    },
    submitted: { label: "Tinjau Bukti", href: `/tugas/${job.id}/tinjau`, icon: "eye" },
    completed: { label: "Lihat Ringkasan", href: `/tugas/${job.id}/selesai`, icon: "check-circle" },
    disputed: { label: "Lihat Sengketa", href: `/tugas/${job.id}/sengketa`, icon: "gavel" },
    claimed: { label: "Buka Chat", href: `/tugas/${job.id}/chat`, icon: "message" },
    awaiting_payment: isRequester
      ? { label: "Bayar Sekarang", href: `/tugas/${job.id}/bayar`, icon: "wallet" }
      : { label: "Menunggu Pembayaran", href: `/tugas/${job.id}/chat`, icon: "clock" },
    funded: { label: "Buka Chat", href: `/tugas/${job.id}/chat`, icon: "message" },
    cancelled: { label: "Kembali", href: "/beranda", icon: "arrow-left" },
    expired: { label: "Kembali", href: "/beranda", icon: "arrow-left" },
    draft: { label: "Lanjutkan Draf", href: "/tugas/baru", icon: "edit" },
    needs_review: { label: "Periksa Tugas", href: `/tugas/${job.id}/tinjau`, icon: "eye" },
  };
  const action = isOpen
    ? { label: "Ambil Tugas", href: `/tugas/${job.id}/chat`, icon: "bolt" }
    : (actions[status] ??
      actions.in_progress ?? { label: "Buka Chat", href: `/tugas/${id}/chat`, icon: "message" });

  async function claim() {
    await runClaim(async () => {
      try {
        const claimed = await claimJob(id);
        if (!claimed) {
          toast.error("Tugas tidak tersedia.");
          return;
        }
        if (claimed.paymentMethod === "cod") {
          toast.success("Tugas COD diambil. Bayar tunai saat selesai.");
          router.push(`/tugas/${id}/chat`);
          return;
        }
        toast.success("Tugas diambil. Selesaikan pembayaran untuk mulai.");
        router.push(`/tugas/${id}/bayar`);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });
  }

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/beranda" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <span className="topbar-title" style={{ fontSize: "1rem" }}>
            Detail Tugas
          </span>
        </div>
        <div className="row gap-8">
          <button
            type="button"
            className="icon-btn"
            aria-label="Bagikan"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              toast.success("Tautan tugas disalin untuk dibagikan.");
            }}
          >
            <Icon name="share" />
          </button>
          <SafetyActions
            jobId={id}
            otherUserId={isRequester ? job.solverId : job.requesterId}
            otherName={isRequester ? (job.solver?.name ?? "Solver") : job.poster.name}
          />
        </div>
      </div>

      <div className="grid-2">
        <div className="stack-lg">
          <Card className="card--pad">
            <Stepper compact steps={stepsFor({ ...job, status })} />
            <div className="row gap-6 wrap mb-12">
              <Badge variant="warning" icon="map-pin">
                {job.mode === "offline" ? "Offline" : "Online"}
              </Badge>
              {job.paymentMethod === "cod" ? (
                <Badge variant="warning" icon="wallet">
                  COD 10%
                </Badge>
              ) : (
                <Badge variant="success" icon="shield-check">
                  Escrow Aman
                </Badge>
              )}
              <Badge variant="gold" icon="star-fill">
                +{job.points} poin
              </Badge>
              <Badge variant="outline">{CATEGORY_LABEL[job.category] ?? "Lainnya"}</Badge>
              {isRequester ? <Badge variant="primary">Tugasmu</Badge> : null}
            </div>
            <h1 className="detail-title">{job.title}</h1>
            <p className="small muted mt-8" style={{ lineHeight: 1.6 }}>
              {job.description}
            </p>
            {job.photos?.length ? (
              <div className="row gap-8 wrap mt-12">
                {job.photos.map((photo, index) => (
                  <div
                    key={photo}
                    role="img"
                    aria-label={`Foto tugas ${index + 1}`}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 12,
                      backgroundImage: `url(${photo})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                ))}
              </div>
            ) : null}

            <div className="detail-price mt-16">
              <div>
                <div className="dp-label">Imbalan tugas</div>
                <div className="dp-value">{formatRupiah(job.price)}</div>
              </div>
              <div className="right">
                <Badge variant="outline" icon="clock">
                  ± {job.duration} menit
                </Badge>
                <div className="tiny mt-4">Dana dikunci setelah kesepakatan</div>
              </div>
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>{job.stops?.length ? "Rute tugas" : "Perkiraan lokasi"}</h2>
              <Badge variant="outline" icon={job.stops?.length ? "navigation" : "lock"}>
                {job.stops?.length ? "2 titik" : "Samar"}
              </Badge>
            </div>
            {job.stops?.length ? (
              <div className="stack-sm">
                {job.stops.map((stop, index) => (
                  <div className="row gap-10 row--top" key={stop.id}>
                    <span className="job-icon">
                      <Icon name={stop.kind === "destination" ? "map-pin" : "package"} />
                    </span>
                    <div className="grow">
                      <div className="strong" style={{ fontSize: "0.9062rem" }}>
                        {index + 1}. {stop.label}
                      </div>
                      {stop.area ? <div className="tiny">{stop.area}</div> : null}
                      {stop.address ? (
                        <div className="tiny">{stop.address}</div>
                      ) : (
                        <div className="tiny">Alamat lengkap dibuka setelah kesepakatan.</div>
                      )}
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <a href={stop.mapsUrl} target="_blank" rel="noreferrer">
                        Maps
                      </a>
                    </Button>
                  </div>
                ))}
                {job.routeDistanceM ? (
                  <div className="notice notice--neutral mt-8" style={{ fontSize: "0.7812rem" }}>
                    <Icon name="navigation" />
                    <span>Perkiraan jarak rute ± {(job.routeDistanceM / 1000).toFixed(1)} km.</span>
                  </div>
                ) : null}
                {routeLink ? (
                  <Button asChild size="sm" variant="outline" className="mt-8">
                    <a href={routeLink} target="_blank" rel="noreferrer">
                      <Icon name="navigation" /> Buka rute di Maps
                    </a>
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="row gap-10">
                <span className="job-icon">
                  <Icon name="map-pin" />
                </span>
                <div className="grow">
                  <div className="strong" style={{ fontSize: "0.9062rem" }}>
                    ± {job.distanceM} m dari {job.area.split(",")[0]}
                  </div>
                  <div className="tiny">
                    Alamat lengkap &amp; titik tepat dibuka setelah kesepakatan.
                  </div>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/peta">Peta</Link>
                </Button>
              </div>
            )}
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Checklist selesai</h2>
              <Badge variant="success">{job.checklist.length} item</Badge>
            </div>
            <ul className="checklist checklist--readonly">
              {job.checklist.map((item) => (
                <li key={item.id}>
                  <span className="check-box">
                    <Icon name="check" />
                  </span>
                  <span className="check-label">{item.label}</span>
                </li>
              ))}
            </ul>
          </Card>

          {job.mode === "online" ? (
            <div className="notice notice--info">
              <Icon name="bolt" />
              <span>
                Tugas online: kamu tidak perlu check-in lokasi. Simpan bukti pekerjaan dan kirim
                lewat chat.
              </span>
            </div>
          ) : (
            <div className="notice notice--info">
              <Icon name="shield" />
              <span>
                Demi keamanan, gunakan chat internal Siapsuruh. Jangan bertemu di lokasi sepi dan
                hindari berbagi nomor pribadi di awal.
              </span>
            </div>
          )}
        </div>

        <aside className="stack-lg sticky-col">
          <Card className="card--pad">
            <div className="card-head">
              <h2>Requester</h2>
              <Badge variant="silver">{isRequester ? "Kamu" : "Requester"}</Badge>
            </div>
            <div className="row gap-12">
              <Avatar size="lg">{job.poster.initials}</Avatar>
              <div className="grow">
                <div className="strong">{job.poster.name}</div>
                <div className="rating-inline">
                  <Icon name="star-fill" /> {job.poster.rating.toLocaleString("id-ID")}
                  {job.poster.verified ? " • Terverifikasi" : ""}
                </div>
              </div>
            </div>
          </Card>

          {job.solver ? (
            <Card className="card--pad">
              <div className="card-head">
                <h2>Solver</h2>
                <Badge variant="success">{isSolver ? "Kamu" : "Ditugaskan"}</Badge>
              </div>
              <div className="row gap-12">
                <Avatar size="lg">{job.solver.initials}</Avatar>
                <div className="grow">
                  <div className="strong">{job.solver.name}</div>
                  <div className="rating-inline">
                    <Icon name="star-fill" /> {job.solver.rating.toLocaleString("id-ID")}
                  </div>
                  <div className="tiny mt-2">Pihak yang mengerjakan tugas</div>
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="card--soft card--pad">
            <div className="row gap-8 mb-8">
              <span style={{ color: "var(--primary-ink)" }}>
                <Icon name="shield-check" />
              </span>
              <span className="strong" style={{ fontSize: "0.875rem" }}>
                Escrow aman
              </span>
            </div>
            <p className="tiny" style={{ color: "var(--on-primary-soft)", lineHeight: 1.55 }}>
              {isRequester
                ? `Dana ${formatRupiah(job.price)} akan dikunci di escrow saat Solver mengambil tugas. Upah cair setelah kamu mengonfirmasi hasil kerja.`
                : `Dana ${formatRupiah(job.price)} dari Requester akan dikunci di escrow setelah kamu mengambil tugas. Upah cair setelah pekerjaan dikonfirmasi.`}
            </p>
          </Card>

          <Card className="card--pad">
            <div className="row gap-8 mb-8">
              <span style={{ color: "var(--tier-gold)" }}>
                <Icon name="sparkles" />
              </span>
              <span className="strong" style={{ fontSize: "0.875rem" }}>
                {isRequester ? "Tips untuk Requester" : "Tips diterima"}
              </span>
            </div>
            <ul className="checklist checklist--readonly" style={{ fontSize: "0.8125rem" }}>
              {isRequester ? (
                <>
                  <li>
                    <span className="check-box">
                      <Icon name="check" />
                    </span>
                    <span className="check-label">
                      Pilih Solver dengan rating dan ulasan yang baik
                    </span>
                  </li>
                  <li>
                    <span className="check-box">
                      <Icon name="check" />
                    </span>
                    <span className="check-label">
                      Konfirmasi detail lewat chat sebelum Solver check-in
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <span className="check-box">
                      <Icon name="check" />
                    </span>
                    <span className="check-label">
                      Bawa perlengkapan sesuai kategori {CATEGORY_LABEL[job.category] ?? "tugas"}
                    </span>
                  </li>
                  <li>
                    <span className="check-box">
                      <Icon name="check" />
                    </span>
                    <span className="check-label">
                      Konfirmasi detail akhir lewat chat sebelum berangkat
                    </span>
                  </li>
                </>
              )}
            </ul>
          </Card>
        </aside>
      </div>

      {!isRequester && job.paymentMethod === "cod" && isOpen ? (
        <div className="notice notice--info mt-16">
          <Icon name="bolt" />
          <span>
            Tugas COD dibayar tunai saat selesai. Komisi jadi utang, sisa limit kamu{" "}
            {formatRupiah(state.creditRemaining)} dari {formatRupiah(state.creditLimit)}.
          </span>
        </div>
      ) : null}

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          {isRequester && isOpen ? (
            pendingOffer ? (
              <>
                <Button
                  variant="outline"
                  size="lg"
                  className="grow"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    toast.success("Tautan tugas disalin untuk dibagikan.");
                  }}
                >
                  <Icon name="share" /> Bagikan
                </Button>
                <Button asChild size="lg" className="grow">
                  <Link href={`/tugas/${job.id}/chat`}>
                    <Icon name="handshake" /> Lihat Tawaran {formatRupiah(pendingOffer.amount)}
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="lg"
                  className="grow"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    toast.success("Tautan tugas disalin untuk dibagikan.");
                  }}
                >
                  <Icon name="share" /> Bagikan Tugas
                </Button>
                <Button asChild size="lg" className="grow">
                  <Link href="/tugasku">
                    <Icon name="clipboard" /> Kelola Tugas
                  </Link>
                </Button>
              </>
            )
          ) : isOpen ? (
            myOffer ? (
              <Button asChild size="lg" className="grow">
                <Link href={`/tugas/${job.id}/chat`}>
                  <Icon name="handshake" /> Lihat Tawaran {formatRupiah(myOffer.amount)}
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="outline" size="lg" className="grow">
                  <Link href={`/tugas/${job.id}/tawar`}>
                    <Icon name="scale" /> Tawar Harga
                  </Link>
                </Button>
                <Button size="lg" className="grow" onClick={claim} disabled={claiming}>
                  <Icon name="bolt" /> {claiming ? "Mengambil…" : "Ambil Tugas"}
                </Button>
              </>
            )
          ) : (
            <>
              <Button asChild variant="outline" size="lg" className="grow">
                <Link href={`/tugas/${job.id}/chat`}>
                  <Icon name="message" /> Chat
                </Link>
              </Button>
              <Button asChild size="lg" className="grow">
                <Link href={action.href}>
                  <Icon name={action.icon} /> {action.label}
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
