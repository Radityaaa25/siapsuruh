"use client";

import { Icon } from "@siapsuruh/ui";
import type { PointerEvent as ReactPointerEvent } from "react";

type Card = {
  icon: string;
  title: string;
  body: string;
  tag: "Offline" | "Online";
};

const CARDS: Card[] = [
  {
    icon: "package",
    title: "Angkat & pindah barang",
    body: "Bantu angkut kulkas, lemari, atau barang besar lain ke tempat tujuan.",
    tag: "Offline",
  },
  {
    icon: "navigation",
    title: "Antar & jemput",
    body: "Antar paket, ambil dokumen, atau titip belanja di sekitar lokasimu.",
    tag: "Offline",
  },
  {
    icon: "sparkles",
    title: "Bersih-bersih",
    body: "Bantu rapikan kos, kantor kecil, atau pasca-acara tanpa repot.",
    tag: "Offline",
  },
  {
    icon: "shopping-bag",
    title: "Belanja titip",
    body: "Titip belanja harian atau ambil pesanan dengan bukti yang jelas.",
    tag: "Offline",
  },
  {
    icon: "image",
    title: "Desain & editing",
    body: "Rapikan desain feed, potong video, sampai konten untuk UMKM.",
    tag: "Online",
  },
  {
    icon: "clipboard",
    title: "Kerja online ringan",
    body: "Input data, riset kecil, atau tugas admin dengan hasil terukur.",
    tag: "Online",
  },
];

export function JobCards() {
  const onMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--rx", `${(-py * 6).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(px * 6).toFixed(2)}deg`);
  };

  const onLeave = (event: ReactPointerEvent<HTMLElement>) => {
    event.currentTarget.style.removeProperty("--rx");
    event.currentTarget.style.removeProperty("--ry");
  };

  return (
    <div className="lp-jasa" data-stagger>
      {CARDS.map((card) => (
        <article
          key={card.title}
          className="lp-jasa-card"
          onPointerMove={onMove}
          onPointerLeave={onLeave}
        >
          <span className={`lp-jasa-tag ${card.tag === "Online" ? "is-online" : ""}`}>
            <Icon name={card.tag === "Online" ? "link" : "map-pin"} /> {card.tag}
          </span>
          <span className="lp-jasa-icon">
            <Icon name={card.icon} />
          </span>
          <strong>{card.title}</strong>
          <p>{card.body}</p>
        </article>
      ))}
    </div>
  );
}
