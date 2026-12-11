"use client";

import { Badge, Button, Icon } from "@siapsuruh/ui";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { LocationPicker } from "@/components/location-picker";
import type { MapPoint } from "@/components/peta/map-view";
import { formatRupiah } from "@/lib/demo-data";
import {
  areaLabel,
  distanceToJob,
  formatDistance,
  INDONESIA_CENTER,
  radiusMeters,
  resolveJobCoords,
} from "@/lib/geo";
import { CATEGORY_ICONS, CATEGORY_LABELS } from "@/lib/job-meta";
import { type UserLocation, useUserLocation } from "@/lib/use-user-location";

const MapView = dynamic(() => import("@/components/peta/map-view").then((mod) => mod.MapView), {
  ssr: false,
  loading: () => <div className="map-skeleton" />,
});

const RADIUS_OPTIONS = ["1 km", "2 km", "5 km"];
type Mode = "offline" | "online";

export function PetaClient() {
  const { state } = useDemo();
  const { location, hydrated, setLocation, requestGps } = useUserLocation();
  const filterRef = useRef<HTMLDivElement>(null);
  const autoOpenedRef = useRef(false);

  const [radius, setRadius] = useState("5 km");
  const [mode, setMode] = useState<Mode>("offline");
  const [category, setCategory] = useState("semua");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [recenterToken, setRecenterToken] = useState(0);
  const [mapLive, setMapLive] = useState(false);

  useEffect(() => {
    if (hydrated && !location && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      setPickerOpen(true);
    }
  }, [hydrated, location]);

  const openJobs = useMemo(() => state.feed.filter((job) => job.status === "open"), [state.feed]);
  const categories = useMemo(
    () => Array.from(new Set(openJobs.map((job) => job.category))),
    [openJobs],
  );

  const radiusM = radiusMeters(radius);
  const filtered = useMemo(() => {
    const list = openJobs.filter((job) => {
      if (job.mode !== mode) return false;
      if (category !== "semua" && job.category !== category) return false;
      if (mode === "offline") {
        if (!location) return false;
        if (distanceToJob(location, job) > radiusM) return false;
      }
      return true;
    });
    if (mode === "offline" && location) {
      return [...list].sort(
        (first, second) => distanceToJob(location, first) - distanceToJob(location, second),
      );
    }
    return list;
  }, [openJobs, mode, category, radiusM, location]);

  const points = useMemo<MapPoint[]>(
    () =>
      filtered.map((job) => {
        const coords = resolveJobCoords(job);
        return {
          id: job.id,
          lat: coords.lat,
          lng: coords.lng,
          price: job.price,
          category: job.category,
        };
      }),
    [filtered],
  );

  const selected = filtered.find((job) => job.id === selectedId) ?? filtered[0];
  const showOfflinePins = mode === "offline" && Boolean(location);
  const mapCenter = location ?? INDONESIA_CENTER;

  const openLocationPicker = () => {
    setPickerOpen(true);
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

  const resetFilters = () => {
    setCategory("semua");
    setMode("offline");
    setRadius("2 km");
  };

  const summary =
    mode === "offline"
      ? location
        ? `${filtered.length} tugas offline • radius ${radius}`
        : "Atur lokasi untuk melihat tugas offline"
      : `${filtered.length} tugas online`;

  const noLocation = !location && mode === "offline";

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Peta Tugas</div>
          <div className="topbar-sub">{summary}</div>
        </div>
        <div className="row gap-8">
          <button
            type="button"
            className="icon-btn"
            aria-label="Atur kategori dan filter"
            aria-pressed={filtersOpen}
            onClick={() => setFiltersOpen((value) => !value)}
          >
            <Icon name="tune" />
          </button>
          <Link className="balance-chip" href="/dompet">
            <Icon name="wallet" /> <span>{formatRupiah(state.balance)}</span>
          </Link>
        </div>
      </div>

      <div className="chip-row mb-16">
        {RADIUS_OPTIONS.map((item) => (
          <button
            type="button"
            key={item}
            className={`chip${radius === item && mode === "offline" ? " is-active" : ""}`}
            onClick={() => {
              setRadius(item);
              setMode("offline");
            }}
          >
            {item}
          </button>
        ))}
        <span className="chip-divider" />
        <button
          type="button"
          className={`chip${mode === "offline" ? " is-active" : ""}`}
          onClick={() => setMode("offline")}
        >
          <Icon name="map-pin" /> Offline
        </button>
        <button
          type="button"
          className={`chip${mode === "online" ? " is-active" : ""}`}
          onClick={() => setMode("online")}
        >
          <Icon name="bolt" /> Online
        </button>
      </div>

      {filtersOpen ? (
        <div className="card filter-panel mb-16" ref={filterRef}>
          <button type="button" className="loc-row" onClick={openLocationPicker}>
            <span className="loc-row-icon" aria-hidden="true">
              <Icon name="map-pin" />
            </span>
            <span className="grow">
              <span className="loc-row-label">Lokasi aktif</span>
              <span className="loc-row-value">
                {location
                  ? `${location.label}${location.sublabel ? ` · ${location.sublabel}` : ""}`
                  : "Belum diatur"}
              </span>
            </span>
            <span className="loc-row-action">
              {location ? "Ganti" : "Atur"} <Icon name="chevron-right" className="icon--sm" />
            </span>
          </button>
          <div className="filter-group">
            <div className="filter-label">Kategori</div>
            <div className="chip-row chip-row--scroll">
              <button
                type="button"
                className={`chip${category === "semua" ? " is-active" : ""}`}
                onClick={() => setCategory("semua")}
              >
                Semua
              </button>
              {categories.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={`chip${category === item ? " is-active" : ""}`}
                  onClick={() => setCategory(item)}
                >
                  <Icon name={CATEGORY_ICONS[item] ?? "clipboard"} />
                  {CATEGORY_LABELS[item] ?? item}
                </button>
              ))}
            </div>
          </div>
          <div className="row--between gap-8">
            <span className="tiny">Radius hanya berlaku untuk tugas offline.</span>
            <Button size="sm" variant="outline" onClick={resetFilters}>
              Reset
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid-2">
        <div className={`map${mapLive ? " map--live" : ""}`} style={{ minHeight: "64vh" }}>
          <MapView
            points={showOfflinePins ? points : []}
            selectedId={selected?.id}
            center={mapCenter}
            zoom={location ? 13.5 : 4.6}
            radiusM={showOfflinePins ? radiusM : 0}
            recenterToken={recenterToken}
            autoFitRadius={showOfflinePins}
            onSelect={setSelectedId}
            onLiveChange={setMapLive}
          />

          <div className="map-controls">
            <button
              type="button"
              className="map-loc-btn"
              onClick={openLocationPicker}
              aria-label="Ganti lokasi"
            >
              <Icon name="map-pin" />
              <span>
                {location
                  ? `${location.label}${mode === "offline" ? ` (${radius})` : ""}`
                  : "Pilih lokasi"}
              </span>
              <Icon name="chevron-down" className="icon--sm" />
            </button>
            <div className="row gap-8">
              <button
                type="button"
                className="icon-btn"
                style={{ boxShadow: "var(--shadow-sm)" }}
                aria-label="Atur kategori dan filter peta"
                aria-pressed={filtersOpen}
                onClick={() => setFiltersOpen((value) => !value)}
              >
                <Icon name="filter" />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ boxShadow: "var(--shadow-sm)" }}
                aria-label="Kembali ke lokasi aktif"
                onClick={() => setRecenterToken((value) => value + 1)}
              >
                <Icon name="my-location" />
              </button>
            </div>
          </div>

          {mode === "online" ? (
            <div className="map-badge">
              <Badge variant="info">
                <Icon name="bolt" /> Tugas online tidak punya lokasi di peta
              </Badge>
            </div>
          ) : null}

          <div className="map-legend">
            <Badge variant="outline" style={{ background: "#fff" }}>
              <Icon name="shield-check" /> Lokasi kasar
            </Badge>
          </div>

          {selected ? (
            <div className="map-overlay-card">
              <div className="row--between gap-12">
                <div className="grow">
                  <div className="row gap-6 mb-8">
                    <Badge variant={selected.mode === "online" ? "info" : "warning"}>
                      <Icon name={selected.mode === "online" ? "bolt" : "map-pin"} />{" "}
                      {selected.mode === "online" ? "Online" : "Offline"}
                    </Badge>
                    <Badge variant="success">
                      <Icon name="shield-check" /> Escrow
                    </Badge>
                  </div>
                  <div className="job-title">{selected.title}</div>
                  <div className="job-meta mt-4">
                    {selected.mode === "offline" && location ? (
                      <span>
                        <Icon name="navigation" /> ±{" "}
                        {formatDistance(distanceToJob(location, selected))} •{" "}
                        {areaLabel(selected.area)}
                      </span>
                    ) : (
                      <span>
                        <Icon name="bolt" /> Dikerjakan online • {areaLabel(selected.area)}
                      </span>
                    )}
                    <span>
                      <Icon name="clock" /> ± {selected.duration} menit
                    </span>
                  </div>
                </div>
                <div className="right">
                  <div className="price">{formatRupiah(selected.price)}</div>
                  <Button asChild size="sm" className="mt-8">
                    <Link href={`/tugas/${selected.id}`}>Lihat Detail</Link>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <aside className="stack sticky-col">
          <div className="notice notice--info">
            <Icon name="shield" />
            <span>
              Lokasi tugas ditampilkan kasar demi keamanan. Alamat persis terbuka setelah
              kesepakatan.
            </span>
          </div>

          <div className="stack">
            {filtered.length === 0 ? (
              <div className="empty">
                <span className="empty-icon">
                  <Icon
                    name={noLocation ? "location-off" : mode === "online" ? "bolt" : "map-pin"}
                  />
                </span>
                <h3>
                  {noLocation
                    ? "Lokasi belum diatur"
                    : mode === "online"
                      ? "Belum ada tugas online"
                      : `Belum ada tugas di radius ${radius} dari ${location?.label ?? "lokasi aktif"}`}
                </h3>
                <p>
                  {noLocation
                    ? "Pilih kota/kabupaten atau gunakan lokasi aktif untuk melihat tugas offline di sekitarmu."
                    : mode === "online"
                      ? "Coba ganti kategori atau kembali ke tugas offline."
                      : "Ganti lokasi, perluas radius, atau pilih kategori lain."}
                </p>
                <div className="row gap-8">
                  {noLocation ? (
                    <Button size="sm" onClick={openLocationPicker}>
                      <Icon name="my-location" /> Atur lokasi
                    </Button>
                  ) : null}
                  {mode === "offline" && location && radius !== "5 km" ? (
                    <Button size="sm" onClick={() => setRadius("5 km")}>
                      Perluas ke 5 km
                    </Button>
                  ) : null}
                  {!noLocation ? (
                    <Button size="sm" variant="outline" onClick={openLocationPicker}>
                      <Icon name="my-location" /> Ganti lokasi
                    </Button>
                  ) : null}
                  {category !== "semua" ? (
                    <Button size="sm" variant="outline" onClick={() => setCategory("semua")}>
                      Semua kategori
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              filtered.map((job) => (
                <button
                  type="button"
                  key={job.id}
                  className={`card job-card peta-job${selected?.id === job.id ? " is-selected" : ""}`}
                  aria-pressed={selected?.id === job.id}
                  onClick={() => setSelectedId(job.id)}
                >
                  <div className="job-top">
                    <Badge variant={job.mode === "online" ? "info" : "warning"}>
                      {job.mode === "online" ? "Online" : "Offline"}
                    </Badge>
                    <Badge variant="success">Escrow Aman</Badge>
                  </div>
                  <div className="job-title-row">
                    <span
                      className={`job-icon${job.category === "antri-belanja" ? " job-icon--amber" : ""}`}
                    >
                      <Icon name={CATEGORY_ICONS[job.category] ?? "package"} />
                    </span>
                    <div>
                      <div className="job-title">{job.title}</div>
                      <div className="job-sub">
                        {job.mode === "offline" && location
                          ? `± ${formatDistance(distanceToJob(location, job))} • ${areaLabel(job.area)}`
                          : `${job.location} • online`}
                      </div>
                    </div>
                  </div>
                  <div className="job-foot">
                    <span className="user-inline">
                      <span className="avatar avatar--sm">{job.poster.initials}</span>
                      <span className="u-name">{job.poster.name}</span>
                    </span>
                    <div className="price">{formatRupiah(job.price)}</div>
                  </div>
                </button>
              ))
            )}
          </div>

          <Button variant="outline" block onClick={openLocationPicker}>
            <Icon name={location ? "my-location" : "map-pin"} />{" "}
            {location ? "Ganti lokasi" : "Atur lokasi"}
          </Button>
        </aside>
      </div>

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
