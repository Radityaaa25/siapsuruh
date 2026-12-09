import type { Metadata } from "next";
import { MasukClient } from "./masuk-client";

export const metadata: Metadata = { title: "Masuk atau Daftar" };

export default function MasukPage() {
  return <MasukClient />;
}
