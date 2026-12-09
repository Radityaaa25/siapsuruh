import type { Metadata } from "next";
import { SengketaClient } from "./sengketa-client";

export const metadata: Metadata = { title: "Pusat Sengketa" };

export default function SengketaPage() {
  return <SengketaClient />;
}
