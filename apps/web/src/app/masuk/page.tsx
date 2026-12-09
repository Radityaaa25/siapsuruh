import type { Metadata } from "next";
import { MasukClient } from "./masuk-client";

export const metadata: Metadata = { title: "Masuk atau Daftar" };

export default async function MasukPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <MasukClient
      next={params.next}
      initialMode={params.mode === "reset" ? "reset" : "masuk"}
      initialError={params.error ?? null}
    />
  );
}
