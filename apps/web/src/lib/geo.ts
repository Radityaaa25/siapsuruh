import type { Job } from "./types";

export type Coord = { lat: number; lng: number };

export const RADIUS_METERS: Record<string, number> = {
  "1 km": 1000,
  "2 km": 2000,
  "5 km": 5000,
};

// Cerminan default server (app_settings.checkin_radius_m / checkin_max_accuracy_m).
// Server tetap memvalidasi; ini hanya untuk umpan balik di klien.
export const CHECKIN_RADIUS_M = 150;
export const CHECKIN_MAX_ACCURACY_M = 100;

export const DAGO_CENTER: Coord = { lat: -6.8855, lng: 107.613 };

export const INDONESIA_CENTER: Coord = { lat: -2.5489, lng: 118.0149 };

const COBLOONG_CENTER: Coord = { lat: -6.8902, lng: 107.6102 };
const BANDUNG_CENTER: Coord = { lat: -6.9175, lng: 107.6191 };

const AREA_CENTERS: Record<string, Coord> = {
  dago: DAGO_CENTER,
  coblong: COBLOONG_CENTER,
  bandung: BANDUNG_CENTER,
};

const FALLBACK_BOUNDS = {
  minLat: -6.905,
  maxLat: -6.875,
  minLng: 107.598,
  maxLng: 107.628,
};

export function radiusMeters(label: string) {
  return RADIUS_METERS[label] ?? 2000;
}

export function areaKey(area: string) {
  const lower = area.toLowerCase();
  if (lower.includes("dago")) return "dago";
  if (lower.includes("coblong")) return "coblong";
  if (lower.includes("bandung")) return "bandung";
  return lower.split(",")[0]?.trim() ?? lower;
}

export function areaLabel(area: string) {
  return area.split(",")[0]?.trim() ?? area;
}

export function areaCenter(area: string): Coord {
  return AREA_CENTERS[areaKey(area)] ?? DAGO_CENTER;
}

function hashId(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function destination(origin: Coord, meters: number, bearingDeg: number): Coord {
  const bearing = (bearingDeg * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = metersPerDegLat * Math.cos((origin.lat * Math.PI) / 180);
  const dLat = (meters * Math.cos(bearing)) / metersPerDegLat;
  const dLng = (meters * Math.sin(bearing)) / metersPerDegLng;
  return { lat: origin.lat + dLat, lng: origin.lng + dLng };
}

export function resolveJobCoords(job: Job): Coord {
  if (typeof job.lat === "number" && typeof job.lng === "number") {
    return { lat: job.lat, lng: job.lng };
  }
  const center = areaCenter(job.area);
  const bearing = hashId(job.id) % 360;
  const spread = Math.min(Math.max(job.distanceM, 150), 700);
  return destination(center, spread, bearing);
}

export function distanceMeters(from: Coord, to: Coord) {
  const earthRadius = 6_371_000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * earthRadius * Math.asin(Math.sqrt(a)));
}

export function distanceToJob(from: Coord, job: Job) {
  return distanceMeters(from, resolveJobCoords(job));
}

export function formatDistance(meters: number) {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
}

export function circlePolygon(center: Coord, radius: number, steps = 48) {
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const point = destination(center, radius, (i * 360) / steps);
    points.push([point.lng, point.lat]);
  }
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: { type: "Polygon" as const, coordinates: [points] },
      },
    ],
  };
}

export function fallbackPosition(coord: Coord) {
  const left =
    ((coord.lng - FALLBACK_BOUNDS.minLng) / (FALLBACK_BOUNDS.maxLng - FALLBACK_BOUNDS.minLng)) *
    100;
  const top =
    ((FALLBACK_BOUNDS.maxLat - coord.lat) / (FALLBACK_BOUNDS.maxLat - FALLBACK_BOUNDS.minLat)) *
    100;
  return {
    left: `${Math.min(88, Math.max(12, left))}%`,
    top: `${Math.min(84, Math.max(18, top))}%`,
  };
}
