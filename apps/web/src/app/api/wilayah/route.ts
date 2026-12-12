import { NextResponse } from "next/server";
import { guard } from "@/lib/http-guard";

export const runtime = "nodejs";

type Region = { code: string; name: string };
type CacheEntry = { data: Region[]; at: number };

const BASE_URL = "https://wilayah.id/api";
const TTL = 12 * 60 * 60 * 1000;
const provinceCache: { value: CacheEntry | null } = { value: null };
const regencyCache = new Map<string, CacheEntry>();

function normalize(input: unknown): Region[] {
  if (!input || typeof input !== "object") return [];
  const data = (input as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      if (typeof record.code !== "string" || typeof record.name !== "string") return null;
      const name = record.name.trim();
      if (!name) return null;
      return { code: record.code, name };
    })
    .filter((item): item is Region => item !== null);
}

async function fetchRegions(url: string) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`wilayah.id merespons ${response.status}`);
  return normalize(await response.json());
}

export async function GET(request: Request) {
  const limited = await guard(request, "wilayah", 60, 60_000);
  if (limited) return limited;

  const url = new URL(request.url);
  const level = url.searchParams.get("level") ?? "provinces";

  try {
    if (level === "provinces") {
      const cached = provinceCache.value;
      if (cached && Date.now() - cached.at < TTL) {
        return NextResponse.json({ data: cached.data });
      }
      const data = await fetchRegions(`${BASE_URL}/provinces.json`);
      provinceCache.value = { data, at: Date.now() };
      return NextResponse.json({ data });
    }

    if (level === "regencies") {
      const province = url.searchParams.get("province") ?? "";
      if (!/^\d{2}$/.test(province)) {
        return NextResponse.json({ error: "Kode provinsi tidak valid." }, { status: 400 });
      }
      const cached = regencyCache.get(province);
      if (cached && Date.now() - cached.at < TTL) {
        return NextResponse.json({ data: cached.data });
      }
      const data = await fetchRegions(`${BASE_URL}/regencies/${province}.json`);
      regencyCache.set(province, { data, at: Date.now() });
      return NextResponse.json({ data });
    }

    return NextResponse.json({ error: "Level wilayah tidak dikenal." }, { status: 400 });
  } catch (error) {
    console.error("[api/wilayah]", error);
    return NextResponse.json(
      { error: "Data wilayah sedang tidak tersedia. Coba lagi." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
