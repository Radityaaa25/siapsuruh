"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { HomeCarousel } from "@/components/home-carousel";
import { JobCard } from "@/components/job-card";
import { formatRupiah } from "@/lib/demo-data";

export function BerandaClient() {
  const { state } = useDemo();
  const [radius, setRadius] = useState("1 km");
  const [tab, setTab] = useState("terdekat");

  const nearby = useMemo(
    () => state.feed.filter((job) => job.status === "open" && job.mode === "offline"),
    [state.feed],
  );
  const online = useMemo(
    () => state.feed.filter((job) => job.status === "open" && job.mode === "online"),
    [state.feed],
  );

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Halo, {state.profile.name.split(" ")[0]}</div>
          <button
            type="button"
            className="row gap-4 tiny"
            style={{ border: 0, background: "transparent", padding: 0, color: "var(--muted)" }}
            onClick={() => toast.info("Pilih area lain akan tersedia lewat peta.")}
          >
            <Icon name="map-pin" className="icon--sm" /> Dago, Bandung{" "}
            <Icon name="chevron-down" className="icon--sm" />
          </button>
        </div>
        <div className="row gap-8">
          <Link className="balance-chip" href="/dompet">
            <Icon name="wallet" /> <span>{formatRupiah(state.balance)}</span>
          </Link>
          <Link className="icon-btn" href="/notifikasi" aria-label="Notifikasi">
            <Icon name="bell" />
            <span className="dot-alert" />
          </Link>
        </div>
      </div>

      <HomeCarousel />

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
                3 tugas offline dalam radius 1 km.
              </div>
            </div>
          </div>
          <Button
            size="sm"
            style={{ background: "#fff", color: "var(--primary-ink)" }}
            onClick={() => toast.success("Feed diperbarui. 3 tugas terbaru ditampilkan.")}
          >
            Lihat
          </Button>
        </div>
      </div>

      <div className="segmented mb-16" role="tablist" aria-label="Jenis tugas">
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
              {nearby.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>

            <aside className="stack sticky-col">
              <Card className="card--pad">
                <div className="card-head">
                  <h2>Ringkasan kamu</h2>
                  <Badge variant="silver">{state.profile.level}</Badge>
                </div>
                <div className="stat-grid">
                  <div className="stat">
                    <div className="stat-value">{state.profile.rating.toLocaleString("id-ID")}</div>
                    <div className="stat-label">Rating</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{state.profile.completed}</div>
                    <div className="stat-label">Selesai</div>
                  </div>
                  <div className="stat">
                    <div className="stat-value">{state.profile.completionRate}%</div>
                    <div className="stat-label">Sukses</div>
                  </div>
                </div>
                <div className="divider" />
                <div className="row--between">
                  <div className="row gap-8">
                    <span
                      className="job-icon"
                      style={{
                        width: 36,
                        height: 36,
                        background: "var(--tier-gold-container)",
                        color: "var(--tier-gold)",
                      }}
                    >
                      <Icon name="star-fill" />
                    </span>
                    <div>
                      <div className="strong" style={{ fontSize: 14 }}>
                        Poin kamu
                      </div>
                      <div className="tiny">Bisa ditukar jadi saldo</div>
                    </div>
                  </div>
                  <span className="strong" style={{ color: "var(--tier-gold)" }}>
                    {state.points}
                  </span>
                </div>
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
            {online.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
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
