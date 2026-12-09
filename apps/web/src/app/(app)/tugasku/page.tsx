import type { Metadata } from "next";
import { TugaskuClient } from "./tugasku-client";

export const metadata: Metadata = { title: "Tugasku" };

export default function TugaskuPage() {
  return <TugaskuClient />;
}
