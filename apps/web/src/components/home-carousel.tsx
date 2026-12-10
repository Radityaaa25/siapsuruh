"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const SLIDES = [
  {
    slug: "belanja",
    title: "Titip belanja",
    text: "Belanja harian dari pasar atau minimarket terdekat.",
    alt: "Dua perempuan berbelanja sayuran di pasar tradisional Indonesia.",
  },
  {
    slug: "angkat-barang",
    title: "Angkat barang",
    text: "Bantu pindahkan perabot atau barang berat.",
    alt: "Dua orang mengangkat kulkas dari pikap di depan rumah.",
  },
  {
    slug: "antar-barang",
    title: "Antar barang",
    text: "Kirim paket ke alamat sekitar.",
    alt: "Kurir motor menyerahkan paket ke penerima di depan pagar rumah.",
  },
  {
    slug: "bersih-bersih",
    title: "Bersih-bersih",
    text: "Bantu rapikan rumah atau kos.",
    alt: "Perempuan mengepel lantai ruang tamu rumah.",
  },
  {
    slug: "kerja-online",
    title: "Kerja online",
    text: "Tugas digital yang bisa dikerjakan dari rumah.",
    alt: "Pria muda bekerja dengan laptop di ruang kerja rumah.",
  },
] as const;

const SIZES = "(max-width: 1040px) 100vw, 1040px";

export function HomeCarousel() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    let last = 0;
    const update = () => {
      frame = 0;
      const next = Math.round(track.scrollLeft / track.clientWidth);
      if (next !== last) {
        last = next;
        setActive(next);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canHover = window.matchMedia("(hover: hover)").matches;
    let paused = false;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;

    const advance = () => {
      if (paused || document.hidden) return;
      const count = SLIDES.length;
      const current = Math.round(track.scrollLeft / track.clientWidth);
      const next = (current + 1) % count;
      track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
    };

    const pause = () => {
      paused = true;
      if (resumeTimer) clearTimeout(resumeTimer);
    };
    const resume = () => {
      paused = false;
    };
    const pauseThenResume = () => {
      paused = true;
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        paused = false;
      }, 6000);
    };

    const timer = setInterval(advance, 4000);
    track.addEventListener("pointerdown", pauseThenResume);
    track.addEventListener("focusin", pause);
    track.addEventListener("focusout", resume);
    if (canHover) {
      track.addEventListener("pointerenter", pause);
      track.addEventListener("pointerleave", resume);
    }

    return () => {
      clearInterval(timer);
      if (resumeTimer) clearTimeout(resumeTimer);
      track.removeEventListener("pointerdown", pauseThenResume);
      track.removeEventListener("focusin", pause);
      track.removeEventListener("focusout", resume);
      if (canHover) {
        track.removeEventListener("pointerenter", pause);
        track.removeEventListener("pointerleave", resume);
      }
    };
  }, []);

  const goTo = (i: number) => {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
  };

  return (
    <section className="home-carousel mb-16" aria-label="Ide tugas di sekitarmu">
      <div className="home-carousel-head">
        <h2 className="home-carousel-heading">Ide tugas untukmu</h2>
        <span className="home-carousel-hint">Geser</span>
      </div>
      <div className="home-carousel-viewport">
        <div className="home-carousel-track" ref={trackRef}>
          {SLIDES.map((s, i) => (
            <Link key={s.slug} href="/tugas/baru" className="home-carousel-slide">
              <picture>
                <source
                  type="image/avif"
                  srcSet={`/images/home/${s.slug}-480.avif 480w, /images/home/${s.slug}-1200.avif 1200w`}
                  sizes={SIZES}
                />
                <source
                  type="image/webp"
                  srcSet={`/images/home/${s.slug}-480.webp 480w, /images/home/${s.slug}-1200.webp 1200w`}
                  sizes={SIZES}
                />
                <img
                  src={`/images/home/${s.slug}-1200.webp`}
                  alt={s.alt}
                  width={1200}
                  height={675}
                  decoding="async"
                  loading={i === 0 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : undefined}
                />
              </picture>
              <div className="home-carousel-caption">
                <span className="home-carousel-title">{s.title}</span>
                <span className="home-carousel-text">{s.text}</span>
              </div>
            </Link>
          ))}
        </div>
        <div className="home-carousel-dots">
          {SLIDES.map((s, i) => (
            <button
              key={s.slug}
              type="button"
              aria-label={`Slide ${i + 1}: ${s.title}`}
              aria-current={active === i}
              className={active === i ? "is-active" : ""}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
