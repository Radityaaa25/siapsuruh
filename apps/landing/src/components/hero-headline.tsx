"use client";

import { useEffect, useState } from "react";
import TextType from "./text-type";

const SPEED = 55;

const lines = [
  { text: "Bantuan cepat,", tag: "span" as const, start: 320 },
  { text: "harga wajar,", tag: "span" as const, start: 1300 },
  { text: "tanpa drama.", tag: "em" as const, start: 2140 },
];

export function HeroHeadline() {
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const timers = lines.map((line, index) =>
      window.setTimeout(() => setActive(index), line.start),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, []);

  return (
    <h1>
      {lines.map((line, index) => (
        <span className="lp-line" key={line.text}>
          <TextType
            as={line.tag}
            text={line.text}
            typingSpeed={SPEED}
            initialDelay={line.start}
            pauseDuration={0}
            loop={false}
            showCursor={active === index}
            hideCursorWhileTyping={false}
            cursorStyle="bar"
            cursorColor="var(--lp-blue)"
            cursorClassName="lp-type-cursor"
            cursorBlinkDuration={0.55}
            startOnVisible={false}
            typeEffect="fade"
          />
        </span>
      ))}
    </h1>
  );
}
