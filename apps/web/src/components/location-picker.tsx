"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GpsResult, UserLocation } from "@/lib/use-user-location";
import {
  geocodeCity,
  getProvinces,
  getRegencies,
  type Region,
  regionType,
  shortRegionName,
} from "@/lib/wilayah";

type LocationPickerProps = {
  open: boolean;
  current: UserLocation | null;
  onClose: () => void;
  onSelect: (location: UserLocation) => void;
  onUseGps: () => Promise<GpsResult>;
};

type LoadState = "idle" | "loading" | "error";

export function LocationPicker({
  open,
  current,
  onClose,
  onSelect,
  onUseGps,
}: LocationPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [provinces, setProvinces] = useState<Region[]>([]);
  const [provinceState, setProvinceState] = useState<LoadState>("idle");
  const [province, setProvince] = useState<Region | null>(null);
  const [cities, setCities] = useState<Region[]>([]);
  const [cityState, setCityState] = useState<LoadState>("idle");
  const [query, setQuery] = useState("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProvinces = useCallback(async () => {
    setProvinceState("loading");
    setError(null);
    try {
      setProvinces(await getProvinces());
      setProvinceState("idle");
    } catch {
      setProvinceState("error");
    }
  }, []);

  const loadCities = useCallback(async (region: Region) => {
    setCityState("loading");
    setError(null);
    try {
      setCities(await getRegencies(region.code));
      setCityState("idle");
    } catch {
      setCityState("error");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setProvince(null);
    setCities([]);
    setCityState("idle");
    setQuery("");
    setError(null);
    setGpsError(null);
    setSelecting(null);
    void loadProvinces();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKey);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 80);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
      window.clearTimeout(focusTimer);
    };
  }, [open, loadProvinces]);

  const selectProvince = (region: Region) => {
    setProvince(region);
    setQuery("");
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 40);
    void loadCities(region);
  };

  const backToProvinces = () => {
    setProvince(null);
    setCities([]);
    setCityState("idle");
    setQuery("");
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleUseGps = async () => {
    setGpsLoading(true);
    setGpsError(null);
    const result = await onUseGps();
    setGpsLoading(false);
    if (!result.ok) setGpsError(result.error);
  };

  const chooseCity = async (city: Region) => {
    if (!province) return;
    setSelecting(city.code);
    setError(null);
    try {
      const place = await geocodeCity(city, province);
      onSelect({
        id: `${province.code}:${city.code}`,
        label: place.label || shortRegionName(city.name),
        sublabel: place.sublabel || province.name,
        lat: place.lat,
        lng: place.lng,
        source: "search",
        provinceCode: province.code,
        provinceName: province.name,
        cityCode: city.code,
        cityName: city.name,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menemukan koordinat wilayah.");
    } finally {
      setSelecting(null);
    }
  };

  const filteredProvinces = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return provinces;
    return provinces.filter((item) => item.name.toLowerCase().includes(needle));
  }, [provinces, query]);

  const filteredCities = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return cities;
    return cities.filter((item) => item.name.toLowerCase().includes(needle));
  }, [cities, query]);

  if (!open) return null;

  const loading = province ? cityState === "loading" : provinceState === "loading";
  const failed = province ? cityState === "error" : provinceState === "error";
  const items = province ? filteredCities : filteredProvinces;

  return (
    <div className="loc-overlay">
      <button type="button" className="loc-backdrop" aria-label="Tutup" onClick={onClose} />
      <div
        className="loc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-picker-title"
      >
        <div className="loc-head">
          <span className="loc-head-icon" aria-hidden="true">
            <Icon name="map-pin" />
          </span>
          <div className="grow">
            <h2 id="location-picker-title">Atur lokasi</h2>
            <p>Cari kota/kabupaten atau pakai lokasi aktif perangkatmu.</p>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--plain"
            aria-label="Tutup"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>

        <div className="loc-body">
          {province ? null : (
            <>
              <button
                type="button"
                className="loc-gps"
                disabled={gpsLoading}
                onClick={handleUseGps}
              >
                <span className="loc-gps-icon" aria-hidden="true">
                  <Icon
                    name={gpsLoading ? "refresh" : "my-location"}
                    className={gpsLoading ? "loc-spin" : undefined}
                  />
                </span>
                <span className="grow">
                  <span className="loc-gps-title">
                    {gpsLoading ? "Mengambil lokasi..." : "Gunakan lokasi saat ini"}
                  </span>
                  <span className="loc-gps-sub">
                    GPS perangkat, akurasi terbaik untuk sekitaranmu.
                  </span>
                </span>
                <Icon name="chevron-right" className="icon--sm" />
              </button>
              {gpsError ? (
                <div className="notice notice--danger" role="alert">
                  <Icon name="warning" />
                  <span>{gpsError}</span>
                </div>
              ) : null}
              {current ? (
                <div className="loc-current">
                  <Icon name="check-circle" />
                  <span className="grow">
                    Lokasi aktif: <strong>{current.label}</strong>
                    {current.sublabel ? ` · ${current.sublabel}` : ""}
                  </span>
                </div>
              ) : null}
            </>
          )}

          {province ? (
            <button type="button" className="loc-back" onClick={backToProvinces}>
              <Icon name="arrow-left" className="icon--sm" /> Semua provinsi
            </button>
          ) : null}

          <div className="loc-search">
            <Icon name="search" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                province
                  ? `Cari kota/kabupaten di ${shortRegionName(province.name)}`
                  : "Cari provinsi..."
              }
              aria-label={province ? "Cari kota atau kabupaten" : "Cari provinsi"}
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className="loc-search-clear"
                aria-label="Hapus pencarian"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
              >
                <Icon name="x" className="icon--sm" />
              </button>
            ) : null}
          </div>

          {error ? (
            <div className="notice notice--danger" role="alert">
              <Icon name="warning" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="loc-scroll">
            {loading ? (
              <div className="loc-list" aria-busy="true">
                {["s1", "s2", "s3", "s4", "s5", "s6"].map((key) => (
                  <div className="loc-item" key={key}>
                    <span
                      className="skeleton"
                      style={{ width: 32, height: 32, borderRadius: 10 }}
                    />
                    <span className="grow">
                      <span
                        className="skeleton skeleton-text"
                        style={{ width: "65%", margin: 0 }}
                      />
                    </span>
                  </div>
                ))}
              </div>
            ) : failed ? (
              <div className="loc-empty">
                <Icon name="cloud-off" />
                <div>Data wilayah gagal dimuat.</div>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-8"
                  onClick={() => (province ? loadCities(province) : loadProvinces())}
                >
                  <Icon name="refresh" /> Coba lagi
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="loc-empty">
                <Icon name="search" />
                <div>Tidak ada wilayah yang cocok dengan “{query}”.</div>
              </div>
            ) : (
              <div className="loc-list">
                {items.map((item) => {
                  const isCity = Boolean(province);
                  const isBusy = selecting === item.code;
                  return (
                    <button
                      type="button"
                      key={item.code}
                      className="loc-item"
                      disabled={selecting !== null}
                      onClick={() => (isCity ? chooseCity(item) : selectProvince(item))}
                    >
                      <span className="loc-item-icon" aria-hidden="true">
                        <Icon name={isCity ? "map-pin" : "map"} />
                      </span>
                      <span className="grow">
                        <span className="loc-item-name">
                          {isCity ? shortRegionName(item.name) : item.name}
                        </span>
                        <span className="loc-item-sub">
                          {isCity
                            ? `${regionType(item.name)} · ${item.code}`
                            : `Provinsi · ${item.code}`}
                        </span>
                      </span>
                      <span className="loc-item-go">
                        <Icon
                          name={isBusy ? "refresh" : isCity ? "my-location" : "chevron-right"}
                          className={`icon--sm${isBusy ? " loc-spin" : ""}`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="loc-note">
            <Icon name="info" className="icon--sm" />
            <span>Data wilayah: wilayah.id · Geocoding: OpenStreetMap</span>
          </div>
        </div>
      </div>
    </div>
  );
}
