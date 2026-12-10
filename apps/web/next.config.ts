import type { NextConfig } from "next";

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

// Pemblokiran framing hanya di production. Di development header ini memblokir
// mobile simulator / preview berbasis iframe sehingga halaman tidak tampil.
const frameSecurityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none';" },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@siapsuruh/ui", "@siapsuruh/db", "@siapsuruh/ai", "@siapsuruh/validators"],
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  async headers() {
    const headers =
      process.env.NODE_ENV === "production"
        ? [...baseSecurityHeaders, ...frameSecurityHeaders]
        : baseSecurityHeaders;
    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;
