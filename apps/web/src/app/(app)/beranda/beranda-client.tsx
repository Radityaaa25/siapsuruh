"use client";

import { Badge, Button, Card, Icon, ThemeToggle } from "@siapsuruh/ui";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { HomeCarousel } from "@/components/home-carousel";
import { JobCard } from "@/components/job-card";
import { LocationPicker } from "@/components/location-picker";
import { formatRupiah } from "@/lib/demo-data";
import { areaLabel, distanceToJob, RADIUS_METERS } from "@/lib/geo";
import { type UserLocation, useUserLocation } from "@/lib/use-user-location";

export function BerandaClient() {
  const { state, unread, feedHasMore, loadMoreFeed } = useDemo();
  const { location, setLocation, requestGps } = useUserLocation();
  const feedAnchorRef = useRef<HTMLDivElement>(null);
  const [radius, setRadius] = useState("5 km");
  const [tab, setTab] = useState("terdekat");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const firstName = state.profile.name.split(" ")[0];
  const initials = state.profile.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const radiusMeters = RADIUS_METERS[radius] ?? 1000;
  const nearby = useMemo(() => {
    if (!location) return [];
    return state.feed
      .filter((job) => job.status === "open" && job.mode === "offline")
      .map((job) => ({ job, distance: distanceToJob(location, job) }))
      .filter((item) => item.distance <= radiusMeters)
      .sort((first, second) => first.distance - second.distance);
  }, [state.feed, radiusMeters, location]);
  const online = useMemo(
    () => state.feed.filter((job) => job.status === "open" && job.mode === "online"),
    [state.feed],
  );

  const showNearby = () => {
    setTab("terdekat");
    feedAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const applyLocation = (next: UserLocation) => {
    setLocation(next);
    setPickerOpen(false);
    toast.success(`Lokasi diatur ke ${next.label}.`);
  };

  const handleGps = async () => {
    const result = await requestGps();
    if (result.ok) {
      setPickerOpen(false);
      toast.success(`Lokasi diperbarui: ${result.location.label}.`);
    } else {
      toast.error(result.error);
    }
    return result;
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      await loadMoreFeed();
    } finally {
      setLoadingMore(false);
    }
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
                <span
                  className="home-avatar"
                  aria-hidden="true"
                  style={
                    state.profile.avatarUrl
                      ? {
                          backgroundImage: `url(${state.profile.avatarUrl})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                          color: "transparent",
                        }
                      : undefined
                  }
                >
                  {initials}
                </span>
                <div className="home-who-text">
                  <div className="home-hi">Halo, {firstName}</div>
                  <div className="home-sub">Mau dibantu apa hari ini?</div>
                </div>
              </div>
              <div className="home-head-actions">
                <ThemeToggle />
                <Link className="icon-btn" href="/chat" aria-label="Chat">
                  <Icon name="message" />
                </Link>
                <Link
                  className="icon-btn icon-btn--bell"
                  href="/notifikasi"
                  aria-label="Notifikasi"
                >
                  <Icon name="bell" />
                  {unread > 0 ? <span className="dot-alert" /> : null}
                </Link>
              </div>
            </div>
            <div className="home-head-sub">
              <button
                type="button"
                className={`home-loc${location ? "" : " is-empty"}`}
                onClick={() => setPickerOpen(true)}
                title={
                  location
                    ? `${location.label}${location.sublabel ? ` · ${location.sublabel}` : ""}`
                    : "Atur lokasi"
                }
              >
                <Icon name="map-pin" className="icon--sm" />
                <span>{location?.label ?? "Atur lokasi"}</span>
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

      <div className="home-promo">
        <div className="row--between gap-12">
          <div className="row gap-12">
            <span className="home-promo-icon" aria-hidden="true">
              <Icon name={location ? "sparkles" : "map-pin"} />
            </span>
            <div>
              <div className="home-promo-title">
                {!location
                  ? "Atur lokasi dulu, yuk"
                  : nearby.length > 0
                    ? `Tugas baru di ${areaLabel(location.label)}`
                    : `Belum ada tugas di ${areaLabel(location.label)}`}
              </div>
              <div className="home-promo-sub">
                {location
                  ? nearby.length > 0
                    ? `${nearby.length} tugas offline dalam radius ${radius}.`
                    : `Belum ada tugas offline dalam radius ${radius}. Coba perluas.`
                  : "Pilih kota/kabupaten atau pakai lokasi aktif untuk lihat tugas di sekitarmu."}
              </div>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="home-promo-btn"
            onClick={() => {
              if (!location) {
                setPickerOpen(true);
                return;
              }
              showNearby();
              toast.success(`${nearby.length} tugas offline dalam radius ${radius}.`);
            }}
          >
            {location ? "Lihat" : "Atur"}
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
                nearby.map(({ job, distance }) => (
                  <JobCard key={job.id} job={job} distanceM={distance} />
                ))
              ) : (
                <Card className="card--pad center" style={{ gridColumn: "1 / -1" }}>
                  <div className="empty" style={{ padding: "24px 12px" }}>
                    <div className="empty-icon">
                      <Icon name={location ? "map-pin" : "location-off"} />
                    </div>
                    <h3>
                      {location
                        ? `Belum ada tugas di radius ${radius} dari ${areaLabel(location.label)}`
                        : "Lokasi belum diatur"}
                    </h3>
                    <p>
                      {location
                        ? "Coba perluas radius atau ganti lokasi."
                        : "Pilih kota/kabupaten atau gunakan lokasi aktif untuk melihat tugas offline di sekitarmu."}
                    </p>
                    {location ? (
                      <Button size="sm" className="mt-12" onClick={() => setRadius("5 km")}>
                        Perluas ke 5 km
                      </Button>
                    ) : (
                      <Button size="sm" className="mt-12" onClick={() => setPickerOpen(true)}>
                        <Icon name="my-location" /> Atur lokasi
                      </Button>
                    )}
                  </div>
                </Card>
              )}
            </div>

            {feedHasMore ? (
              <div className="center mt-12" style={{ gridColumn: "1 / -1" }}>
                <Button variant="outline" size="sm" disabled={loadingMore} onClick={handleLoadMore}>
                  <Icon name="refresh" /> {loadingMore ? "Memuat…" : "Muat lebih banyak"}
                </Button>
              </div>
            ) : null}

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
                  <span className="strong" style={{ fontSize: "0.875rem" }}>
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
                  <h2 style={{ fontSize: "0.9375rem" }}>Butuh bantuan cepat?</h2>
                </div>
                <p className="small muted" style={{ lineHeight: 1.5 }}>
                  Tulis kebutuhanmu, AI kami rapikan jadi tugas yang jelas.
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
                {location
                  ? `${nearby.length} tugas offline aktif di sekitar ${areaLabel(location.label)}. Buka peta untuk melihat sebarannya.`
                  : "Atur lokasi dulu untuk melihat sebaran tugas offline di sekitarmu."}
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

      <LocationPicker
        open={pickerOpen}
        current={location}
        onClose={() => setPickerOpen(false)}
        onSelect={applyLocation}
        onUseGps={handleGps}
      />
    </>
  );
}
