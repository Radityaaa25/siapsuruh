import type { Metadata } from "next";
import { TawarClient } from "./tawar-client";

export const metadata: Metadata = { title: "Tawar Harga" };

export default function TawarPage() {
  return <TawarClient />;
}
