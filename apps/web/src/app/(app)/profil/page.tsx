import type { Metadata } from "next";
import { ProfilClient } from "./profil-client";

export const metadata: Metadata = { title: "Profil & Pengaturan" };

export default function ProfilPage() {
  return <ProfilClient />;
}
