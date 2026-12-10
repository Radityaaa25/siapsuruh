import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Plus_Jakarta_Sans, Source_Code_Pro } from "next/font/google";
import { Toaster } from "sonner";
import "@siapsuruh/ui/styles/globals.css";
import { PWARegister } from "@/components/pwa-register";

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
  title: {
    default: "Siapsuruh — Butuh bantuan cepat? Tulis aja, kami rapikan.",
    template: "%s — Siapsuruh",
  },
  description:
    "Marketplace micro-job di Indonesia. Tulis kebutuhanmu, AI merapikan jadi checklist. Harga kamu tentukan sendiri, dana aman di escrow sampai selesai.",
  applicationName: "Siapsuruh",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Siapsuruh" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#eef2fb",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        {children}
        <Toaster position="top-center" richColors closeButton />
        <PWARegister />
      </body>
    </html>
  );
}
