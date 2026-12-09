import type { Metadata } from "next";
import { PratinjauClient } from "./pratinjau-client";

export const metadata: Metadata = { title: "Pratinjau Tugas AI" };

export default function PratinjauPage() {
  return <PratinjauClient />;
}
