import { NextResponse } from "next/server";
import { guard } from "@/lib/http-guard";

export const runtime = "nodejs";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org";
const USER_AGENT = "Siapsuruh/1.0 (+https://github.com/Radityaaa25/siapsuruh)";
const SEARCH_TTL = 24 * 60 * 60 * 1000;
const REVERSE_TTL = 6 * 60 * 60 * 1000;
const cache = new Map<string, { value: GeoPlace; at: number }>();
let lastRequest = 0;

type NominatimAddress = {
  city_district?: string;
  city?: string;
  town?: string;
  county?: string;
  municipality?: string;
  village?: string;
  state?: string;
  region?: string;
  country?: string;
  country_code?: string;
};

type NominatimResult = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
};

type GeoPlace = {
  label: string;
  sublabel?: string;
  city?: string;
  province?: string;
  lat: number;
  lng: number;
  displayName?: string;
};

function clean(value: string | undefined | null) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function shortRegionName(name: string) {
  return name.replace(/^(Kota Administrasi|Kabupaten Administrasi|Kota|Kabupaten)\s+/i, "").trim();
}

function buildPlace(result?: NominatimResult): GeoPlace | null {
  if (!result) return null;
  const lat = Number(result.lat);
  const lng = Number(result.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const address = result.address ?? {};
  const city = clean(
    address.city_district ||
      address.city ||
      address.town ||
      address.county ||
      address.municipality ||
      address.village ||
      result.name,
  );
  const province = clean(address.state || address.region || address.city || address.town);
  const label = shortRegionName(clean(city || result.name || "Lokasi"));
  const sublabel = province && province !== label ? province : undefined;

  if (!label) return null;
  return {
    label,
    sublabel,
    city: city || undefined,
    province: province || undefined,
    lat,
    lng,
    displayName: clean(result.display_name) || undefined,
  };
}

async function queryNominatim(path: string, params: Record<string, string>) {
  const wait = Math.max(0, 1050 - (Date.now() - lastRequest));
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();

  const url = new URL(path, NOMINATIM_URL);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "id",
      "User-Agent": USER_AGENT,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Nominatim merespons ${response.status}`);
  return (await response.json()) as NominatimResult | NominatimResult[];
}

export async function GET(request: Request) {
  const limited = await guard(request, "geo", 60, 60_000);
  if (limited) return limited;

  const url = new URL(request.url);
  const q = clean(url.searchParams.get("q")).slice(0, 160);
  const latRaw = url.searchParams.get("lat");
  const lngRaw = url.searchParams.get("lng");

  try {
    if (latRaw && lngRaw) {
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return NextResponse.json({ error: "Koordinat tidak valid." }, { status: 400 });
      }

      const key = `r:${lat.toFixed(3)},${lng.toFixed(3)}`;
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < REVERSE_TTL) {
        return NextResponse.json(cached.value);
      }

      const result = await queryNominatim("/reverse", {
        format: "jsonv2",
        lat: String(lat),
        lon: String(lng),
        zoom: "10",
        addressdetails: "1",
      });
      const place = buildPlace(Array.isArray(result) ? result[0] : result);
      if (!place) {
        return NextResponse.json({ error: "Lokasi tidak ditemukan." }, { status: 404 });
      }
      cache.set(key, { value: place, at: Date.now() });
      return NextResponse.json(place);
    }

    if (q.length < 3) {
      return NextResponse.json({ error: "Kata kunci terlalu pendek." }, { status: 400 });
    }

    const key = `q:${q.toLowerCase()}`;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < SEARCH_TTL) {
      return NextResponse.json(cached.value);
    }

    const result = await queryNominatim("/search", {
      format: "jsonv2",
      q,
      limit: "1",
      countrycodes: "id",
      addressdetails: "1",
      "accept-language": "id",
    });
    const first = Array.isArray(result) ? result[0] : result;
    const place = first ? buildPlace(first) : null;
    if (!place) {
      return NextResponse.json({ error: "Wilayah tidak ditemukan." }, { status: 404 });
    }
    cache.set(key, { value: place, at: Date.now() });
    return NextResponse.json(place, {
      headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
    });
  } catch (error) {
    console.error("[api/geo]", error);
    return NextResponse.json(
      { error: "Layanan lokasi sedang tidak tersedia. Coba lagi." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
