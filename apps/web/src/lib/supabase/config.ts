export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function isSupabaseConfigured() {
  return getSupabaseEnv() !== null;
}

export function getTurnstileSiteKey() {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return key?.trim() ? key : null;
}

const DEFAULT_NEXT = "/beranda";

/**
 * Sanitasi parameter `next` supaya hanya boleh path internal.
 * Menolak URL absolut, protocol-relative (`//evil.com`), dan backslash trick
 * untuk mencegah open redirect setelah login / callback OAuth.
 */
export function safeNextPath(value: string | null | undefined, fallback = DEFAULT_NEXT) {
  if (!value) return fallback;
  const candidate = value.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.startsWith("/\\")) {
    return fallback;
  }
  try {
    const url = new URL(candidate, "https://siapsuruh.local");
    if (url.origin !== "https://siapsuruh.local") return fallback;
    if (!url.pathname.startsWith("/") || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function authCallbackUrl(next = DEFAULT_NEXT) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
}
