"use client";

import { Badge, Button, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";

const POSITIONS: Record<string, { left: string; top: string }> = {
  "job-kulkas": { left: "30%", top: "40%" },
  "job-apotek": { left: "66%", top: "31%" },
  "job-kamar": { left: "24%", top: "70%" },
  "job-foto": { left: "56%", top: "64%" },
  "job-desain": { left: "78%", top: "55%" },
};

const ICONS: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  kurir: "navigation",
  lainnya: "clipboard",
};

export function PetaClient() {
  const { state } = useDemo();
  const offline = useMemo(
    () => state.feed.filter((job) => job.status === "open" && job.mode === "offline"),
    [state.feed],
  );
  const [selectedId, setSelectedId] = useState(offline[0]?.id ?? "job-kulkas");
  const [radius, setRadius] = useState("2 km");
  const selected: Job | undefined = offline.find((job) => job.id === selectedId) ?? offline[0];

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Peta Tugas</div>
          <div className="topbar-sub">
            {offline.length} tugas offline • radius {radius}
          </div>
        </div>
        <div className="row gap-8">
          <button
            type="button"
            className="icon-btn"
            aria-label="Filter"
            onClick={() => toast.info("Filter kategori dibuka.")}
          >
            <Icon name="tune" />
          </button>
          <Link className="balance-chip" href="/dompet">
            <Icon name="wallet" /> <span>{formatRupiah(state.balance)}</span>
          </Link>
        </div>
      </div>

      <div className="chip-row mb-16">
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
        <span style={{ width: 1, background: "var(--line)", margin: "0 2px" }} />
        <button type="button" className="chip is-active">
          <Icon name="map-pin" /> Offline
        </button>
        <button type="button" className="chip">
          <Icon name="bolt" /> Online
        </button>
      </div>

      <div className="grid-2">
        <div className="map" style={{ minHeight: "64vh" }}>
          <div className="map-controls">
            <Badge variant="primary" style={{ boxShadow: "var(--shadow-sm)", padding: "8px 12px" }}>
              <Icon name="map-pin" /> Dago, Bandung ({radius})
            </Badge>
            <button
              type="button"
              className="icon-btn"
              style={{ boxShadow: "var(--shadow-sm)" }}
              aria-label="Filter peta"
              onClick={() => toast.info("Geser peta untuk menjelajah area.")}
            >
              <Icon name="filter" />
            </button>
          </div>

          <div className="map-pins">
            {offline.slice(0, 5).map((job) => (
              <button
                type="button"
                key={job.id}
                className={`map-pin${selected?.id === job.id ? " map-pin--primary is-active" : ""}`}
                style={POSITIONS[job.id] ?? { left: "50%", top: "50%" }}
                aria-label={`Tugas ${formatRupiah(job.price)}`}
                onClick={() => setSelectedId(job.id)}
              >
                {selected?.id === job.id ? (
                  <Icon name={ICONS[job.category] ?? "package"} className="icon--sm" />
                ) : null}
                {formatRupiah(job.price)}
              </button>
            ))}
            <span
              className="map-pin map-pin--me"
              style={{ left: "45%", top: "50%" }}
              role="img"
              aria-label="Lokasi kamu"
            >
              <Icon name="navigation" className="icon--sm" />
            </span>
          </div>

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
                    <Badge variant="warning">
                      <Icon name="map-pin" /> Offline
                    </Badge>
                    <Badge variant="success">
                      <Icon name="shield-check" /> Escrow
                    </Badge>
                  </div>
                  <div className="job-title">{selected.title}</div>
                  <div className="job-meta mt-4">
                    <span>
                      <Icon name="navigation" /> ± {selected.distanceM} m •{" "}
                      {selected.area.split(",")[0]}
                    </span>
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
            {offline.slice(0, 3).map((job) => (
              <Link
                key={job.id}
                href={`/tugas/${job.id}`}
                className="card card-interactive job-card"
              >
                <div className="job-top">
                  <Badge variant="warning">Offline</Badge>
                  <Badge variant="success">Escrow Aman</Badge>
                </div>
                <div className="job-title-row">
                  <span
                    className={`job-icon${job.category === "antri-belanja" ? " job-icon--amber" : ""}`}
                  >
                    <Icon name={ICONS[job.category] ?? "package"} />
                  </span>
                  <div>
                    <div className="job-title">{job.title}</div>
                    <div className="job-sub">
                      ± {job.distanceM} m • {job.area.split(",")[0]}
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
              </Link>
            ))}
          </div>

          <Button asChild variant="outline" block>
            <Link href="/beranda">
              <Icon name="search" /> Coba area lain
            </Link>
          </Button>
        </aside>
      </div>
    </>
  );
}
