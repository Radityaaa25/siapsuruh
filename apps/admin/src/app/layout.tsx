import type { Metadata } from "next";
import { Instrument_Sans, Plus_Jakarta_Sans, Source_Code_Pro } from "next/font/google";
import { Toaster } from "sonner";
import { AdminShell } from "../components/admin-shell";
import "@siapsuruh/ui/styles/globals.css";

const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const body = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-instrument",
  display: "swap",
});

const mono = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-source-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Siapsuruh Admin", template: "%s — Siapsuruh Admin" },
  description: "Panel moderasi Siapsuruh. Review tugas, sengketa, pengguna, dan audit log.",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <AdminShell>{children}</AdminShell>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
