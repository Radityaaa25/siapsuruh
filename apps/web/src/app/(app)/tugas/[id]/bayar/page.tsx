import type { Metadata } from "next";
import { BayarClient } from "./bayar-client";

export const metadata: Metadata = { title: "Bayar Tugas" };

export default function BayarPage() {
  return <BayarClient />;
}
