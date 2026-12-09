"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "./config";

type BrowserClient = ReturnType<typeof createBrowserClient>;

let client: BrowserClient | null = null;

export function getBrowserSupabase(): BrowserClient | null {
  const env = getSupabaseEnv();
  if (!env) return null;
  if (!client) {
    client = createBrowserClient(env.url, env.key);
  }
  return client;
}
