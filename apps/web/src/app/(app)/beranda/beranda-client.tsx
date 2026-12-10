"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { HomeCarousel } from "@/components/home-carousel";
import { JobCard } from "@/components/job-card";
import { formatRupiah } from "@/lib/demo-data";

const RADIUS_METERS: Record<string, number> = { "1 km": 1000, "2 km": 2000, "5 km": 5000 };

export function BerandaClient() {
  const { state, unread } = useDemo();
  const router = useRouter();
  const feedAnchorRef = useRef<HTMLDivElement>(null);
  const [radius, setRadius] = useState("1 km");
  const [tab, setTab] = useState("terdekat");

  const firstName = state.profile.name.split(" ")[0];
  const initials = state.profile.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const radiusMeters = RADIUS_METERS[radius] ?? 1000;
  const nearby = useMemo(
    () =>
      state.feed.filter(
        (job) => job.status === "open" && job.mode === "offline" && job.distanceM <= radiusMeters,
      ),
    [state.feed, radiusMeters],
  );
  const online = useMemo(
    () => state.feed.filter((job) => job.status === "open" && job.mode === "online"),
    [state.feed],
  );

  const showNearby = () => {
    setTab("terdekat");
    feedAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <div className="home-top">
        <div className="home-top-decor" aria-hidden="true">
          <span className="deco deco--butter" />
          <span className="deco deco--sky" />
          <span className="deco deco--ring" />
          <span className="deco deco--ring-sm" />
          <span className="deco deco--dots" />
          <span className="deco deco--plus">+</span>
          <span className="deco deco--arc" />
        </div>
        <div className="home-top-inner">
          <div className="home-head">
            <div className="home-head-top">
              <div className="home-who">
                <span className="home-avatar" aria-hidden="true">
                  {initials}
                </span>
                <div className="home-who-text">
                  <div className="home-hi">Halo, {firstName}</div>
                  <div className="home-sub">Mau dibantu apa hari ini?</div>
                </div>
              </div>
              <Link className="icon-btn icon-btn--bell" href="/notifikasi" aria-label="Notifikasi">
                <Icon name="bell" />
                {unread > 0 ? <span className="dot-alert" /> : null}
              </Link>
            </div>
            <div className="home-head-sub">
              <button type="button" className="home-loc" onClick={() => router.push("/peta")}>
                <Icon name="map-pin" className="icon--sm" />
                <span>Dago, Bandung</span>
                <Icon name="chevron-down" className="icon--sm" />
              </button>
              <Link className="balance-chip balance-chip--gold" href="/dompet">
                <Icon name="wallet" />
                <span className="balance-chip-txt">
                  <span className="balance-chip-label">Saldo</span>
                  <span className="balance-chip-value">{formatRupiah(state.balance)}</span>
                </span>
              </Link>
            </div>
          </div>

          <HomeCarousel />
        </div>
      </div>

      <div
        className="card card--pad mb-16"
        style={{
          background: "linear-gradient(120deg,#12395a,#2f5f87)",
          border: 0,
          color: "#fff",
          boxShadow: "0 10px 24px rgba(18,57,90,.2)",
        }}
      >
        <div className="row--between gap-12">
          <div className="row gap-10">
            <span
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: "rgba(255,255,255,.14)",
                display: "grid",
                placeItems: "center",
              }}
            >
              <Icon name="bolt" />
            </span>
            <div>
              <div className="strong" style={{ fontSize: 15 }}>
                Tugas baru masuk di Dago!
              </div>
              <div style={{ fontSize: 12.5, opacity: 0.85 }}>
                {nearby.length > 0
                  ? `${nearby.length} tugas offline dalam radius ${radius}.`
                  : `Belum ada tugas offline di radius ${radius}. Coba perluas radius.`}
              </div>
            </div>
          </div>
          <Button
            size="sm"
            style={{ background: "#fff", color: "var(--primary-ink)" }}
            onClick={() => {
              showNearby();
              toast.success(`${nearby.length} tugas offline dalam radius ${radius}.`);
            }}
          >
            Lihat
          </Button>
        </div>
      </div>

      <div ref={feedAnchorRef} className="segmented mb-16" role="tablist" aria-label="Jenis tugas">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "terdekat"}
          className={tab === "terdekat" ? "is-active" : ""}
          onClick={() => setTab("terdekat")}
        >
          <Icon name="map-pin" /> Terdekat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "online"}
          className={tab === "online" ? "is-active" : ""}
          onClick={() => setTab("online")}
        >
          <Icon name="bolt" /> Online
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "peta"}
          className={tab === "peta" ? "is-active" : ""}
          onClick={() => setTab("peta")}
        >
          <Icon name="map" /> Peta
        </button>
      </div>

      {tab === "terdekat" ? (
        <section>
          <div className="row--between mb-12">
            <div className="chip-row">
              {["1 km", "2 km", "5 km"].map((item) => (
                <button
                  type="button"
                  key={item}
                  className={`chip${radius === item ? " is-active" : ""}`}
                  onClick={() => setRadius(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/peta">
                <Icon name="map" /> Peta
              </Link>
            </Button>
          </div>

          <div className="grid-2">
            <div className="feed-grid">
              {nearby.length > 0 ? (
                nearby.map((job) => <JobCard key={job.id} job={job} />)
              ) : (
                <Card className="card--pad center" style={{ gridColumn: "1 / -1" }}>
                  <div className="empty" style={{ padding: "24px 12px" }}>
                    <div className="empty-icon">
                      <Icon name="map-pin" />
                    </div>
                    <h3>Belum ada tugas di radius {radius}</h3>
                    <p>Coba perluas radius untuk melihat tugas offline lain di sekitarmu.</p>
                    <Button size="sm" className="mt-12" onClick={() => setRadius("5 km")}>
                      Perluas ke 5 km
                    </Button>
                  </div>
                </Card>
              )}
            </div>

            <aside className="stack sticky-col">
              <Card className="card--pad summary-card">
                <div className="card-head">
                  <div className="summary-title">
                    <span className="summary-title-ico" aria-hidden="true">
                      <Icon name="sparkles" />
                    </span>
                    <h2>Ringkasan kamu</h2>
                  </div>
                  <Badge variant="silver">{state.profile.level}</Badge>
                </div>
                <div className="stat-grid summary-stats">
                  <div className="stat stat--rating">
                    <span className="stat-ico" aria-hidden="true">
                      <Icon name="star-fill" />
                    </span>
                    <div className="stat-value">{state.profile.rating.toLocaleString("id-ID")}</div>
                    <div className="stat-label">Rating</div>
                  </div>
                  <div className="stat stat--done">
                    <span className="stat-ico" aria-hidden="true">
                      <Icon name="check-circle" />
                    </span>
                    <div className="stat-value">{state.profile.completed}</div>
                    <div className="stat-label">Selesai</div>
                  </div>
                  <div className="stat stat--success">
                    <span className="stat-ico" aria-hidden="true">
                      <Icon name="trending-up" />
                    </span>
                    <div className="stat-value">{state.profile.completionRate}%</div>
                    <div className="stat-label">Sukses</div>
                  </div>
                </div>
                <div className="success-meter" aria-hidden="true">
                  <span style={{ width: `${state.profile.completionRate}%` }} />
                </div>
                <p className="summary-note">
                  {state.profile.completionRate >= 90
                    ? "Kerja rapi! Pertahankan tingkat suksesmu."
                    : "Selesaikan tugas tepat waktu untuk menaikkan tingkat sukses."}
                </p>
                <div className="divider" />
                <Link className="summary-points" href="/dompet">
                  <span className="summary-points-ico" aria-hidden="true">
                    <Icon name="star-fill" />
                  </span>
                  <span className="summary-points-text">
                    <span className="strong">Poin kamu</span>
                    <span className="tiny">Bisa ditukar jadi saldo</span>
                  </span>
                  <span className="summary-points-value">
                    {state.points}
                    <Icon name="arrow-right" className="icon--sm" />
                  </span>
                </Link>
              </Card>

              <Card
                className="card--pad"
                style={{ background: "var(--primary-soft)", borderColor: "transparent" }}
              >
                <div className="row gap-8 mb-8">
                  <span style={{ color: "var(--primary-ink)" }}>
                    <Icon name="shield-check" />
                  </span>
                  <span className="strong" style={{ fontSize: 14 }}>
                    Ingat keselamatan
                  </span>
                </div>
                <p className="small muted" style={{ lineHeight: 1.5 }}>
                  Chat hanya lewat Siapsuruh. Jangan bagikan nomor telepon atau data rekening di
                  awal.
                </p>
                <Button asChild variant="ghost" size="sm" className="mt-8">
                  <Link href="/syarat">
                    Baca panduan <Icon name="arrow-right" />
                  </Link>
                </Button>
              </Card>

              <Card className="card--pad">
                <div className="row--between mb-8">
                  <h2 style={{ fontSize: 15 }}>Butuh bantuan cepat?</h2>
                </div>
                <p className="small muted" style={{ lineHeight: 1.5 }}>
                  Tulis kebutuhanmu, AI kami rapikan jadi tugas dan harga wajar.
                </p>
                <Button asChild block className="mt-12">
                  <Link href="/tugas/baru">
                    <Icon name="plus" /> Posting tugas
                  </Link>
                </Button>
              </Card>
            </aside>
          </div>
        </section>
      ) : null}

      {tab === "online" ? (
        <section>
          <div className="notice notice--info mb-16">
            <Icon name="info" />
            <span>
              Tugas online bisa dikerjakan dari mana saja — termasuk saat izin lokasi dimatikan.
            </span>
          </div>
          <div className="feed-grid">
            {online.length > 0 ? (
              online.map((job) => <JobCard key={job.id} job={job} />)
            ) : (
              <Card className="card--pad center" style={{ gridColumn: "1 / -1" }}>
                <div className="empty" style={{ padding: "24px 12px" }}>
                  <div className="empty-icon">
                    <Icon name="bolt" />
                  </div>
                  <h3>Belum ada tugas online</h3>
                  <p>Posting kebutuhanmu dan biarkan Solver di seluruh Indonesia membantunya.</p>
                  <Button asChild className="mt-12">
                    <Link href="/tugas/baru">
                      <Icon name="plus" /> Posting tugas
                    </Link>
                  </Button>
                </div>
              </Card>
            )}
          </div>
        </section>
      ) : null}

      {tab === "peta" ? (
        <section>
          <Card className="card--pad center">
            <div className="empty" style={{ padding: "24px 12px" }}>
              <div className="empty-icon">
                <Icon name="map" />
              </div>
              <h3>Tugas dalam radius {radius}</h3>
              <p>
                {nearby.length} tugas offline aktif di sekitar Dago. Buka peta untuk melihat
                sebarannya.
              </p>
              <Button asChild className="mt-12">
                <Link href="/peta">
                  <Icon name="my-location" /> Buka Peta
                </Link>
              </Button>
            </div>
          </Card>
        </section>
      ) : null}
    </>
  );
}
