"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect } from "react";

function formatCount(value: number, prefix: string) {
  return `${prefix}${Math.round(value).toLocaleString("id-ID")}`;
}

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;

    gsap.registerPlugin(ScrollTrigger);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: Array<() => void> = [];

    const nav = root.querySelector<HTMLElement>(".lp-nav");
    const progress = root.querySelector<HTMLElement>(".lp-progress");

    const onScroll = () => {
      nav?.classList.toggle("is-scrolled", window.scrollY > 20);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => window.removeEventListener("scroll", onScroll));

    // Angka menghitung naik (langsung final saat reduced motion).
    for (const counter of gsap.utils.toArray<HTMLElement>("[data-count]")) {
      const target = Number(counter.dataset.count ?? "0");
      const prefix = counter.dataset.prefix ?? "";
      if (reduce) {
        counter.textContent = formatCount(target, prefix);
        continue;
      }
      const value = { n: 0 };
      gsap.to(value, {
        n: target,
        duration: 1.1,
        ease: "power2.out",
        scrollTrigger: { trigger: counter, start: "top 88%", once: true },
        onUpdate: () => {
          counter.textContent = formatCount(value.n, prefix);
        },
      });
    }

    const ctx = gsap.context(() => {
      if (progress) {
        gsap.fromTo(
          progress,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: "none",
            scrollTrigger: {
              trigger: document.documentElement,
              start: "top top",
              end: "bottom bottom",
              scrub: 0.3,
            },
          },
        );
      }

      if (reduce) {
        root.querySelector(".lp-how")?.classList.add("is-static");
        root.querySelectorAll(".lp-receipt-track > div").forEach((dot) => {
          dot.classList.add("is-on");
        });
        return;
      }

      // Masuk hero.
      const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
      if (nav) intro.from(nav, { y: -20, autoAlpha: 0, duration: 0.6 });
      intro
        .from(".lp-eyebrow", { y: 10, autoAlpha: 0, duration: 0.45 }, "-=0.25")
        .from(".lp-hero-lead", { y: 16, autoAlpha: 0, duration: 0.55 }, "-=0.1")
        .from(
          ".lp-hero-actions > *",
          { y: 14, autoAlpha: 0, duration: 0.5, stagger: 0.08 },
          "-=0.36",
        )
        .from(".lp-hero-meta", { autoAlpha: 0, duration: 0.45 }, "-=0.3")
        .from(
          ".lp-hero-visual",
          { y: 30, autoAlpha: 0, scale: 0.98, duration: 0.95, ease: "power2.out" },
          "-=0.72",
        )
        .from(".lp-proof-item", { y: 12, autoAlpha: 0, duration: 0.4, stagger: 0.07 }, "-=0.55");

      // Reveal & stagger.
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
        gsap.from(element, {
          y: 28,
          autoAlpha: 0,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: { trigger: element, start: "top 86%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((parent) => {
        gsap.from(parent.querySelectorAll<HTMLElement>(":scope > *"), {
          y: 18,
          autoAlpha: 0,
          duration: 0.5,
          stagger: 0.07,
          ease: "power2.out",
          scrollTrigger: { trigger: parent, start: "top 88%", once: true },
        });
      });

      // Parallax.
      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((element) => {
        const speed = Number(element.dataset.speed ?? "0.2");
        gsap.fromTo(
          element,
          { y: speed * 90 },
          {
            y: -speed * 90,
            ease: "none",
            scrollTrigger: { trigger: element, start: "top bottom", end: "bottom top", scrub: 0.6 },
          },
        );
      });

      // Reveal judul kata demi kata.
      root.querySelectorAll<HTMLElement>("[data-words]").forEach((heading) => {
        if (heading.dataset.split === "1") return;
        const words = (heading.textContent ?? "").trim().split(/\s+/);
        if (!words.length) return;
        heading.dataset.split = "1";
        heading.textContent = "";
        const spans: HTMLSpanElement[] = [];
        words.forEach((word, index) => {
          const span = document.createElement("span");
          span.className = "lp-word";
          span.textContent = word;
          heading.appendChild(span);
          if (index < words.length - 1) heading.appendChild(document.createTextNode(" "));
          spans.push(span);
        });
        gsap.from(spans, {
          y: 22,
          autoAlpha: 0,
          duration: 0.7,
          ease: "power4.out",
          stagger: 0.035,
          scrollTrigger: { trigger: heading, start: "top 88%", once: true },
        });
      });

      // Pinned scrollytelling: Cara kerja (desktop) / reveal bertumpuk (mobile).
      const mm = gsap.matchMedia();
      cleanups.push(() => mm.revert());

      mm.add("(min-width: 900px)", () => {
        const how = root.querySelector<HTMLElement>(".lp-how");
        const pin = root.querySelector<HTMLElement>(".lp-how-pin");
        const howTrack = root.querySelector<HTMLElement>(".lp-how-track");
        const panels = Array.from(root.querySelectorAll<HTMLElement>(".lp-how-panel"));
        if (!how || !pin || !howTrack || panels.length < 2) return;

        how.classList.add("is-pinned");
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: how,
            start: "top top",
            end: () => `+=${window.innerHeight * (panels.length - 1) * 1.1}`,
            scrub: 0.35,
            pin,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });
        panels.forEach((panel, index) => {
          if (index === 0) return;
          const prev = panels[index - 1];
          if (!prev) return;
          const label = index - 1;
          tl.to(prev, { scale: 0.97, autoAlpha: 0.55, duration: 1, ease: "none" }, label).fromTo(
            panel,
            { y: () => howTrack.offsetHeight },
            { y: 0, duration: 1, ease: "none" },
            label,
          );
        });
        tl.to({}, { duration: 0.45 });

        return () => {
          how.classList.remove("is-pinned");
        };
      });

      mm.add("(max-width: 899px)", () => {
        const panels = Array.from(root.querySelectorAll<HTMLElement>(".lp-how-panel"));
        panels.forEach((panel) => {
          gsap.from(panel, {
            y: 24,
            autoAlpha: 0,
            duration: 0.6,
            ease: "power3.out",
            scrollTrigger: { trigger: panel, start: "top 88%", once: true },
          });
        });
      });

      // Jasa: kartu bergulir horizontal saat section di-pin (desktop).
      mm.add("(min-width: 900px)", () => {
        const section = root.querySelector<HTMLElement>(".lp-jasa-section");
        const pinEl = root.querySelector<HTMLElement>(".lp-jasa-section .lp-wrap");
        const viewport = root.querySelector<HTMLElement>(".lp-jasa-viewport");
        const track = root.querySelector<HTMLElement>(".lp-jasa");
        if (!section || !pinEl || !viewport || !track) return;

        section.classList.add("is-pinned");
        const distance = () => Math.max(0, track.scrollWidth - viewport.clientWidth);
        if (distance() < 80) {
          section.classList.remove("is-pinned");
          return;
        }

        const tween = gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: pinEl,
            start: "top 14%",
            end: () => `+=${distance() * 1.1}`,
            scrub: 0.6,
            pin: pinEl,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });

        return () => {
          tween.scrollTrigger?.kill();
          tween.kill();
          section.classList.remove("is-pinned");
          gsap.set(track, { clearProps: "transform" });
        };
      });

      // Struk dana: Dibayar → Ditahan → Cair.
      const track = root.querySelector<HTMLElement>(".lp-receipt-track");
      if (track) {
        const dots = Array.from(track.querySelectorAll<HTMLElement>(":scope > div"));
        const tl = gsap.timeline({
          scrollTrigger: { trigger: track, start: "top 85%", once: true },
        });
        dots.forEach((dot, index) => {
          tl.call(() => dot.classList.add("is-on"), [], index * 0.55);
        });
      }
    }, root);

    return () => {
      ctx.revert();
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  return <div className="lp-progress" aria-hidden="true" />;
}
