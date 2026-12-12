import type { Metadata } from "next";
import { isDemoMode } from "@/lib/app-mode";
import { DompetClient } from "./dompet-client";

export const metadata: Metadata = { title: "Dompet & Poin" };

export default function DompetPage() {
  return <DompetClient demoMode={isDemoMode()} />;
}
