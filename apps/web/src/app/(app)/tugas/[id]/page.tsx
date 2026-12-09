import type { Metadata } from "next";
import { TugasDetailClient } from "./detail-client";

export const metadata: Metadata = { title: "Detail Tugas" };

export default function TugasDetailPage() {
  return <TugasDetailClient />;
}
