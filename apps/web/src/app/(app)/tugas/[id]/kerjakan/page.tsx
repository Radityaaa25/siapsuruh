import type { Metadata } from "next";
import { KerjakanClient } from "./kerjakan-client";

export const metadata: Metadata = { title: "Kerjakan Tugas" };

export default function KerjakanPage() {
  return <KerjakanClient />;
}
