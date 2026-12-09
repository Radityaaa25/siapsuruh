import type { Metadata } from "next";
import { TinjauClient } from "./tinjau-client";

export const metadata: Metadata = { title: "Tinjau Bukti Tugas" };

export default function TinjauPage() {
  return <TinjauClient />;
}
