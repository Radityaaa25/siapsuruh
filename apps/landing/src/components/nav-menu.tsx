"use client";

import { useEffect, useRef, useState } from "react";

type Item = { label: string; href: string };

export function NavMenu({ links, loginHref }: { links: Item[]; loginHref: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onClick);
    };
  }, [open]);

  return (
    <div className="lp-nav-menu" ref={wrapRef}>
      <button
        type="button"
        className="lp-burger"
        aria-expanded={open}
        aria-controls="lp-nav-panel"
        aria-label={open ? "Tutup menu" : "Buka menu"}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="lp-burger-lines" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </button>

      <div id="lp-nav-panel" className={`lp-nav-panel ${open ? "is-open" : ""}`}>
        {links.map((link) => (
          <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
            {link.label}
          </a>
        ))}
        <a href={loginHref} onClick={() => setOpen(false)}>
          Masuk
        </a>
      </div>
    </div>
  );
}
