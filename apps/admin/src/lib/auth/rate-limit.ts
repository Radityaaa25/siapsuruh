import "server-only";

const ACTION_LIMIT = 20;
const WINDOW_MS = 60_000;
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

function inMemoryLimit(adminId: string): string | null {
  const now = Date.now();
  if (memoryBuckets.size > 1_000) {
    for (const [key, bucket] of memoryBuckets) {
      if (bucket.resetAt <= now) memoryBuckets.delete(key);
    }
  }

  const key = `admin-action:${adminId}`;
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  if (bucket.count >= ACTION_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return `Terlalu banyak tindakan admin. Coba lagi dalam ${retryAfter} detik.`;
  }

  bucket.count += 1;
  return null;
}

function unavailableMessage() {
  return "Rate limiter admin tidak tersedia. Aksi tidak dijalankan; coba lagi nanti.";
}

export async function checkAdminActionRateLimit(adminId: string): Promise<string | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) {
    if (process.env.NODE_ENV === "production") {
      return "Rate limiter admin belum dikonfigurasi. Hubungi administrator sistem.";
    }
    return inMemoryLimit(adminId);
  }
  if (!url || !token) {
    console.error("Admin rate limiter configuration is incomplete.");
    return unavailableMessage();
  }

  let endpoint: URL;
  try {
    endpoint = new URL(url);
  } catch {
    console.error("Admin rate limiter URL is invalid.");
    return unavailableMessage();
  }
  if (endpoint.protocol !== "https:") {
    console.error("Admin rate limiter must use HTTPS.");
    return unavailableMessage();
  }

  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", `siapsuruh:admin-action:${adminId}`],
        ["PEXPIRE", `siapsuruh:admin-action:${adminId}`, WINDOW_MS, "NX"],
      ]),
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) {
      console.error("Admin rate limiter returned HTTP", response.status);
      return unavailableMessage();
    }

    const body: unknown = await response.json();
    if (!Array.isArray(body) || body.length < 2) {
      console.error("Admin rate limiter returned an invalid response.");
      return unavailableMessage();
    }
    const first = body[0];
    const second = body[1];
    if (
      typeof first !== "object" ||
      first === null ||
      !("result" in first) ||
      typeof second !== "object" ||
      second === null ||
      ("error" in second && second.error)
    ) {
      console.error("Admin rate limiter pipeline failed.");
      return unavailableMessage();
    }

    const rawCount = first.result;
    const count =
      typeof rawCount === "number"
        ? rawCount
        : typeof rawCount === "string"
          ? Number(rawCount)
          : NaN;
    if (!Number.isSafeInteger(count) || count < 1) {
      console.error("Admin rate limiter returned an invalid counter.");
      return unavailableMessage();
    }
    if (count > ACTION_LIMIT) {
      return "Terlalu banyak tindakan admin. Coba lagi dalam satu menit.";
    }
    return null;
  } catch (error) {
    console.error("Admin rate limiter request failed.", error);
    return unavailableMessage();
  }
}
