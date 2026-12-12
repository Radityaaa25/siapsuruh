// Site mode, independent of NODE_ENV (Vercel always runs NODE_ENV=production).
// "demo" allows sandbox payments and mock eKYC; "production" fails closed.

export type AppMode = "demo" | "production";

export function appMode(): AppMode {
  return process.env.APP_MODE === "production" ? "production" : "demo";
}

export function isDemoMode(): boolean {
  return appMode() === "demo";
}

export function isProductionMode(): boolean {
  return appMode() === "production";
}
