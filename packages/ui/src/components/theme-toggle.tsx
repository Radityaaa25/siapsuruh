"use client";

import { useEffect, useState } from "react";
import { cn } from "../lib/cn";
import { Icon } from "./icon";

type Theme = "light" | "dark";

const STORAGE_KEY = "siapsuruh-theme";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function ThemeToggle({
  variant = "icon",
  className,
}: {
  variant?: "icon" | "row";
  className?: string;
}) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(readTheme());
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Mode privat / localStorage penuh: tema tetap berlaku di sesi ini.
    }
  }

  const label = theme === "dark" ? "Mode terang" : "Mode gelap";
  const icon = theme === "dark" ? "sun" : "moon";

  if (variant === "row") {
    return (
      <button type="button" onClick={toggle} className={cn("nav-link", className)}>
        <Icon name={icon} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn("icon-btn", className)}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} />
    </button>
  );
}
