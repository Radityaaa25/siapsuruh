"use client";

import { useEffect, useState } from "react";

// Headline diketik sampai penuh, lalu dihapus per huruf, lalu lanjut frasa
// berikutnya (loop). Teks lengkap tetap ada di HTML server; saat
// prefers-reduced-motion, animasi tidak dijalankan.
export function TypeCycle({
  phrases,
  className = "",
}: {
  phrases: readonly string[];
  className?: string;
}) {
  const first = phrases[0] ?? "";
  const [text, setText] = useState(first);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setText("");
    setRunning(true);
  }, []);

  useEffect(() => {
    if (!running) return;

    let phraseIndex = 0;
    let charIndex = 0;
    let deleting = false;
    let timer = 0;

    const tick = () => {
      const phrase = phrases[phraseIndex] ?? "";

      if (!deleting) {
        charIndex += 1;
        setText(phrase.slice(0, charIndex));
        if (charIndex >= phrase.length) {
          deleting = true;
          timer = window.setTimeout(tick, 1900);
          return;
        }
        timer = window.setTimeout(tick, 52 + Math.random() * 44);
      } else {
        charIndex -= 1;
        setText(phrase.slice(0, Math.max(0, charIndex)));
        if (charIndex <= 0) {
          deleting = false;
          phraseIndex = (phraseIndex + 1) % phrases.length;
          timer = window.setTimeout(tick, 420);
          return;
        }
        timer = window.setTimeout(tick, 26);
      }
    };

    timer = window.setTimeout(tick, 480);
    return () => window.clearTimeout(timer);
  }, [running, phrases]);

  return (
    <span className={`type-cycle ${className}`}>
      <span className="lp-sr">{phrases.join(". ")}</span>
      <span aria-hidden="true">{text}</span>
      <span className="type-cycle-caret" aria-hidden="true" />
    </span>
  );
}
