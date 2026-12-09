import type { Metadata } from "next";
import { DompetClient } from "./dompet-client";

export const metadata: Metadata = { title: "Dompet & Poin" };

export default function DompetPage() {
  return <DompetClient />;
}
