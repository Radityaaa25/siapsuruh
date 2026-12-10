"use client";

import { Icon } from "@siapsuruh/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const SLIDES = [
  {
    icon: "sparkles",
    eyebrow: "AI yang bantu rapikan",
    title: "Tulis kebutuhanmu, kami rapikan jadi tugas.",
    description:
      "Ceritakan saja dengan bahasa sehari-hari. AI menyusunnya jadi checklist dan perkiraan harga yang wajar.",
  },
  {
    icon: "map-pin",
    eyebrow: "Kerja di sekitar",
    title: "Ambil tugas terdekat, upahnya jelas.",
    description:
      "Temukan tugas offline di sekitarmu atau tugas online dari mana saja. Semua detail dan upah tampil transparan.",
  },
  {
    icon: "shield-check",
    eyebrow: "Dana aman di escrow",
    title: "Dibayar setelah pekerjaan beres.",
    description:
      "Dana requester dikunci di escrow. Upah cair ke dompetmu begitu bukti tugas disetujui. Tenang untuk kedua pihak.",
  },
] as const;

function setOnboarded() {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: penanda onboarding ringan yang dibaca proxy server.
    document.cookie = "siapsuruh-onboarded=1; path=/; max-age=31536000; samesite=lax";
  } catch {
    // Cookie diblokir: tetap lanjut, halaman tujuan tetap bisa dibuka.
  }
}

export function OnboardingClient({ next }: { next?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const slide = SLIDES[step] ?? SLIDES[0];
  const isLast = step === SLIDES.length - 1;
  const target = next?.startsWith("/") ? `/masuk?next=${encodeURIComponent(next)}` : "/masuk";

  function finish() {
    setOnboarded();
    router.replace(target);
  }

  function advance() {
    if (isLast) {
      finish();
    } else {
      setStep((value) => value + 1);
    }
  }

  return (
    <main className="onb-screen">
      <div className="onb-blob onb-blob--a" aria-hidden="true" />
      <div className="onb-blob onb-blob--b" aria-hidden="true" />

      <div className="onb-inner">
        <div className="onb-brand-side">
          <div className="onb-topbar">
            <span className="onb-brand">
              <span className="brand-mark">
                <Icon name="handshake" />
              </span>
              <span className="onb-wordmark">
                <span>Siap</span>suruh
              </span>
            </span>
            <button type="button" className="onb-skip" onClick={finish}>
              Lewati
            </button>
          </div>

          <div className="onb-visual" key={step}>
            <div className="onb-art">
              <span className="onb-art-glow" aria-hidden="true" />
              <span className="onb-art-icon">
                <Icon name={slide.icon} />
              </span>
            </div>
          </div>
        </div>

        <div className="onb-content">
          <div className="onb-copy">
            <span className="onb-eyebrow">{slide.eyebrow}</span>
            <h1 className="onb-title">{slide.title}</h1>
            <p className="onb-desc">{slide.description}</p>
          </div>

          <div className="onb-dots" aria-hidden="true">
            {SLIDES.map((item, index) => (
              <span key={item.icon} className={`onb-dot${index === step ? " is-active" : ""}`} />
            ))}
          </div>
          <span className="sr-only">
            Langkah {step + 1} dari {SLIDES.length}
          </span>

          <div className="onb-actions">
            <button type="button" className="onb-start" onClick={advance}>
              {isLast ? "Mulai sekarang" : "Lanjut"}
              <Icon name="arrow-right" />
            </button>
            <button type="button" className="onb-login" onClick={finish}>
              Sudah punya akun? <strong>Masuk</strong>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
