import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@siapsuruh/ui", "@siapsuruh/db", "@siapsuruh/validators"],
};

export default nextConfig;
