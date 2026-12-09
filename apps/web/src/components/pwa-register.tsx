"use client";

import { useEffect } from "react";

export function PWARegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Registrasi PWA opsional; aplikasi tetap berjalan tanpa service worker.
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
