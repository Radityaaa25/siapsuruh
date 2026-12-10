"use client";

import { useCallback, useEffect, useState } from "react";
import type { GeoPlace } from "./wilayah";

export type UserLocation = {
  id: string;
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
  source: "search" | "gps";
  provinceCode?: string;
  provinceName?: string;
  cityCode?: string;
  cityName?: string;
};

export type GpsResult =
  | { ok: true; accuracy: number; location: UserLocation }
  | { ok: false; error: string };

export const ACTIVE_LOCATION_KEY = "siapsuruh.active-location.v2";
export const LOCATION_CHANGED_EVENT = "siapsuruh:location-changed";

function isStoredLocation(value: unknown): value is UserLocation {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.label === "string" &&
    typeof candidate.lat === "number" &&
    Number.isFinite(candidate.lat) &&
    typeof candidate.lng === "number" &&
    Number.isFinite(candidate.lng) &&
    (candidate.source === "search" || candidate.source === "gps")
  );
}

function readStoredLocation() {
  try {
    const raw = window.localStorage.getItem(ACTIVE_LOCATION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isStoredLocation(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function reverseGeocode(lat: number, lng: number): Promise<GeoPlace | null> {
  try {
    const response = await fetch(`/api/geo?lat=${lat}&lng=${lng}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    return (await response.json()) as GeoPlace;
  } catch {
    return null;
  }
}

export function useUserLocation() {
  const [location, setLocationState] = useState<UserLocation | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setLocationState(readStoredLocation());
    setHydrated(true);
  }, []);

  const setLocation = useCallback((next: UserLocation) => {
    setLocationState(next);
    try {
      window.localStorage.setItem(ACTIVE_LOCATION_KEY, JSON.stringify(next));
    } catch {
      // localStorage bisa diblokir; abaikan.
    }
    window.dispatchEvent(new Event(LOCATION_CHANGED_EVENT));
  }, []);

  const clearLocation = useCallback(() => {
    setLocationState(null);
    try {
      window.localStorage.removeItem(ACTIVE_LOCATION_KEY);
    } catch {
      // abaikan
    }
    window.dispatchEvent(new Event(LOCATION_CHANGED_EVENT));
  }, []);

  const requestGps = useCallback(async (): Promise<GpsResult> => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return { ok: false, error: "Perangkat ini tidak mendukung GPS." };
    }

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          const place = await reverseGeocode(lat, lng);
          const next: UserLocation = {
            id: "gps",
            label: place?.label || "Lokasi saat ini",
            sublabel: place?.sublabel,
            lat,
            lng,
            source: "gps",
            provinceName: place?.province,
            cityName: place?.city,
          };
          setLocation(next);
          resolve({ ok: true, accuracy: Math.round(position.coords.accuracy), location: next });
        },
        (error) => {
          resolve({
            ok: false,
            error:
              error.code === 1
                ? "Izin lokasi ditolak. Aktifkan izin lokasi di browser."
                : "Gagal mengambil lokasi. Coba lagi.",
          });
        },
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
      );
    });
  }, [setLocation]);

  return { location, hydrated, setLocation, clearLocation, requestGps };
}
