export type Region = { code: string; name: string };

export type GeoPlace = {
  label: string;
  sublabel?: string;
  city?: string;
  province?: string;
  lat: number;
  lng: number;
  displayName?: string;
};

let provincesPromise: Promise<Region[]> | null = null;
const regencyCache = new Map<string, Promise<Region[]>>();

async function readRegions(response: Response) {
  const payload = (await response.json().catch(() => null)) as {
    data?: Region[];
    error?: string;
  } | null;
  if (!response.ok) {
    throw new Error(payload?.error ?? "Gagal memuat data wilayah.");
  }
  return payload?.data ?? [];
}

export function getProvinces() {
  if (!provincesPromise) {
    provincesPromise = fetch("/api/wilayah?level=provinces", {
      headers: { Accept: "application/json" },
    })
      .then(readRegions)
      .catch((error) => {
        provincesPromise = null;
        throw error;
      });
  }
  return provincesPromise;
}

export function getRegencies(provinceCode: string) {
  const cached = regencyCache.get(provinceCode);
  if (cached) return cached;

  const promise = fetch(
    `/api/wilayah?level=regencies&province=${encodeURIComponent(provinceCode)}`,
    {
      headers: { Accept: "application/json" },
    },
  )
    .then(readRegions)
    .catch((error) => {
      regencyCache.delete(provinceCode);
      throw error;
    });
  regencyCache.set(provinceCode, promise);
  return promise;
}

export function shortRegionName(name: string) {
  return name.replace(/^(Kota Administrasi|Kabupaten Administrasi|Kota|Kabupaten)\s+/i, "").trim();
}

export function regionType(name: string) {
  if (/^Kota Administrasi/i.test(name)) return "Kota Adm.";
  if (/^Kabupaten Administrasi/i.test(name)) return "Kab. Adm.";
  if (/^Kota\b/i.test(name)) return "Kota";
  if (/^Kabupaten\b/i.test(name)) return "Kabupaten";
  return "Wilayah";
}

async function geocode(query: string, signal?: AbortSignal) {
  const response = await fetch(`/api/geo?q=${encodeURIComponent(query)}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  const payload = (await response.json().catch(() => null)) as
    | (GeoPlace & { error?: string })
    | null;
  if (!response.ok || !payload) {
    throw new Error(payload?.error ?? "Koordinat wilayah tidak ditemukan.");
  }
  return payload;
}

export async function geocodeCity(city: Region, province: Region, signal?: AbortSignal) {
  const queries = [
    `${city.name}, ${province.name}, Indonesia`,
    `${shortRegionName(city.name)}, ${province.name}, Indonesia`,
  ];

  let lastError: unknown;
  for (const query of queries) {
    try {
      return await geocode(query, signal);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Koordinat wilayah tidak ditemukan.");
}
