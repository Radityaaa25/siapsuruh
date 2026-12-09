import type { Metadata } from "next";
import { SelesaiClient } from "./selesai-client";

export const metadata: Metadata = { title: "Tugas Selesai" };

export default function SelesaiPage() {
  return <SelesaiClient />;
}
