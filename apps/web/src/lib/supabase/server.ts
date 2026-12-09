import { createServerSupabase } from "@siapsuruh/db";
import { cookies } from "next/headers";
import { isSupabaseConfigured } from "./config";

export async function getServerSupabase() {
  if (!isSupabaseConfigured()) return null;
  const store = await cookies();
  return createServerSupabase({
    getAll: () => store.getAll(),
    set: (name, value, options) =>
      store.set(name, value, options as Parameters<typeof store.set>[2]),
  });
}
