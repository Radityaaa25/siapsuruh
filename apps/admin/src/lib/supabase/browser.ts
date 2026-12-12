"use client";

import { createBrowserSupabase } from "@siapsuruh/db";

export function getAdminBrowserSupabase() {
  return createBrowserSupabase();
}
