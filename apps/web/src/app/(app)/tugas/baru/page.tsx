import type { Metadata } from "next";
import { isDemoMode } from "@/lib/app-mode";
import { PostingClient } from "./posting-client";

export const metadata: Metadata = { title: "Tugas Baru" };

export default function PostingPage() {
  return <PostingClient demoMode={isDemoMode()} />;
}
