import { NextResponse } from "next/server";

/** Trust platform headers only when actually behind a proxy (e.g. Vercel). */
function trustProxy(): boolean {
  return Boolean(process.env.VERCEL) || process.env.TRUST_PROXY === "1";
}

export function clientIp(request: Request): string {
  if (!trustProxy()) return "unknown";
  const real = request.headers.get("x-real-ip");
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "unknown";
}

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [entryKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(entryKey);
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  if (bucket.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { ok: true, retryAfter: 0 };
}

/**
 * Cross-instance fixed-window counter via the Upstash Redis REST API. Returns
 * the new count, or null when Upstash is not configured/unreachable so the
 * caller can fall back to the in-memory limiter.
 */
async function upstashIncr(key: string, windowMs: number): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["PEXPIRE", key, windowMs, "NX"],
      ]),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Array<{ result?: number }>;
    const count = body?.[0]?.result;
    return typeof count === "number" ? count : null;
  } catch {
    return null;
  }
}

/** Returns a 429 response when the caller exceeds the limit, otherwise null. */
export async function guard(
  request: Request,
  name: string,
  limit: number,
  windowMs = 60_000,
): Promise<Response | null> {
  const key = `rl:${name}:${clientIp(request)}`;
  const count = await upstashIncr(key, windowMs);
  const result =
    count === null
      ? rateLimit(key, limit, windowMs)
      : { ok: count <= limit, retryAfter: Math.ceil(windowMs / 1000) };
  if (result.ok) return null;
  return NextResponse.json(
    { error: "Terlalu banyak permintaan. Coba lagi nanti." },
    { status: 429, headers: { "Retry-After": String(result.retryAfter) } },
  );
}

export function oversize(request: Request, maxBytes: number): boolean {
  const length = Number(request.headers.get("content-length") ?? 0);
  return Number.isFinite(length) && length > maxBytes;
}

/**
 * Reads and parses a JSON body while enforcing a decoded byte cap, so clients
 * cannot bypass limits by omitting content-length (chunked bodies).
 */
export async function readJson<T>(
  request: Request,
  maxBytes: number,
): Promise<{ data: T } | { error: "too_large" | "invalid" }> {
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) return { error: "too_large" };
  try {
    return { data: JSON.parse(text) as T };
  } catch {
    return { error: "invalid" };
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
