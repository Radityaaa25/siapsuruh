import type { Metadata } from "next";
import { CheckinClient } from "./checkin-client";

export const metadata: Metadata = { title: "Check-in Lokasi" };

export default function CheckinPage() {
  return <CheckinClient />;
}
