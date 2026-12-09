import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@siapsuruh/ui", "@siapsuruh/db", "@siapsuruh/ai", "@siapsuruh/validators"],
};

export default nextConfig;
