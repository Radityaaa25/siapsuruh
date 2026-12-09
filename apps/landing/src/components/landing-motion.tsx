"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";

export function LandingMotion() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;

    gsap.registerPlugin(ScrollTrigger);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const cleanups: Array<() => void> = [];

    const nav = root.querySelector<HTMLElement>(".lp-nav");
    const progress = root.querySelector<HTMLElement>(".lp-progress");

    const onScroll = () => {
      nav?.classList.toggle("is-scrolled", window.scrollY > 16);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => window.removeEventListener("scroll", onScroll));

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

      if (!reduce) {
        const intro = gsap.timeline({ defaults: { ease: "power3.out" } });

        if (nav) {
          intro.from(nav, { y: -18, autoAlpha: 0, duration: 0.6 });
        }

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
            ".pv",
            { y: 28, autoAlpha: 0, scale: 0.985, duration: 0.95, ease: "power2.out" },
            "-=0.72",
          )
          .from(".lp-proof-item", { y: 12, autoAlpha: 0, duration: 0.4, stagger: 0.07 }, "-=0.55");

        gsap.to(".pv-laptop", {
          yPercent: -5,
          ease: "none",
          scrollTrigger: {
            trigger: ".lp-hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        });

        gsap.to(".pv-phone", {
          yPercent: 7,
          ease: "none",
          scrollTrigger: {
            trigger: ".lp-hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        });

        gsap.to(".lp-earn", {
          yPercent: -3,
          ease: "none",
          scrollTrigger: {
            trigger: ".lp-solver",
            start: "top bottom",
            end: "bottom top",
            scrub: 0.7,
          },
        });

        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
          gsap.from(element, {
            y: 26,
            autoAlpha: 0,
            duration: 0.7,
            ease: "power3.out",
            scrollTrigger: {
              trigger: element,
              start: "top 86%",
              once: true,
            },
          });
        });

        gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((parent) => {
          gsap.from(parent.querySelectorAll<HTMLElement>(":scope > *"), {
            y: 16,
            autoAlpha: 0,
            duration: 0.5,
            stagger: 0.07,
            ease: "power2.out",
            scrollTrigger: {
              trigger: parent,
              start: "top 88%",
              once: true,
            },
          });
        });

        if (fine) {
          root.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((element) => {
            const xTo = gsap.quickTo(element, "x", { duration: 0.35, ease: "power3.out" });
            const yTo = gsap.quickTo(element, "y", { duration: 0.35, ease: "power3.out" });

            const move = (event: PointerEvent) => {
              const rect = element.getBoundingClientRect();
              xTo((event.clientX - (rect.left + rect.width / 2)) * 0.16);
              yTo((event.clientY - (rect.top + rect.height / 2)) * 0.16);
            };

            const leave = () => {
              xTo(0);
              yTo(0);
            };

            element.addEventListener("pointermove", move);
            element.addEventListener("pointerleave", leave);
            cleanups.push(() => {
              element.removeEventListener("pointermove", move);
              element.removeEventListener("pointerleave", leave);
            });
          });
        }
      }
    }, root);

    return () => {
      ctx.revert();
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  useEffect(() => {
    const dot = dotRef.current;
    const ring = ringRef.current;
    const root = document.querySelector<HTMLElement>(".lp");
    if (!dot || !ring || !root) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    root.classList.add("has-cursor");
    gsap.set([dot, ring], { xPercent: -50, yPercent: -50 });

    const dotX = gsap.quickTo(dot, "x", { duration: 0.08, ease: "power2.out" });
    const dotY = gsap.quickTo(dot, "y", { duration: 0.08, ease: "power2.out" });
    const ringX = gsap.quickTo(ring, "x", { duration: 0.32, ease: "power3.out" });
    const ringY = gsap.quickTo(ring, "y", { duration: 0.32, ease: "power3.out" });

    let visible = false;

    const move = (event: PointerEvent) => {
      dotX(event.clientX);
      dotY(event.clientY);
      ringX(event.clientX);
      ringY(event.clientY);

      if (!visible) {
        visible = true;
        dot.classList.add("is-visible");
        ring.classList.add("is-visible");
      }
    };

    const over = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      const interactive = Boolean(target?.closest("a, button, summary, [data-cursor]"));
      dot.classList.toggle("is-active", interactive);
      ring.classList.toggle("is-active", interactive);
    };

    const leave = () => {
      visible = false;
      dot.classList.remove("is-visible");
      ring.classList.remove("is-visible");
    };

    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("mouseleave", leave);

    return () => {
      root.classList.remove("has-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerover", over);
      document.removeEventListener("mouseleave", leave);
    };
  }, []);

  return (
    <>
      <div className="lp-progress" aria-hidden="true" />
      <div className="lp-cursor" ref={dotRef} aria-hidden="true" />
      <div className="lp-cursor-ring" ref={ringRef} aria-hidden="true" />
    </>
  );
}
