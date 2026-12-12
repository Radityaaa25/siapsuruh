import { NextResponse } from "next/server";
import { appMode } from "@/lib/app-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    status: "ok",
    mode: appMode(),
    time: new Date().toISOString(),
  });
}
