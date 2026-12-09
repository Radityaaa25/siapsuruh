export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function isSupabaseConfigured() {
  return getSupabaseEnv() !== null;
}

export function authCallbackUrl(next = "/beranda") {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
