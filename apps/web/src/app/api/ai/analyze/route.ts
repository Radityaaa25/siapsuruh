import { analyzeTask } from "@siapsuruh/ai";
import { AnalyzeInput } from "@siapsuruh/validators";
import { NextResponse } from "next/server";
import { isProductionMode } from "@/lib/app-mode";
import { clientIp, guard, oversize } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";
import { verifyTurnstile } from "@/lib/turnstile-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await guard(request, "analyze", 20, 60_000);
  if (limited) return limited;
  if (oversize(request, 16_000)) {
    return NextResponse.json({ error: "Teks terlalu panjang." }, { status: 413 });
  }

  const supabase = await getServerSupabase();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Harus masuk untuk menganalisis tugas." }, { status: 401 });
    }
    const { data: aiEnabled } = await supabase.rpc("ai_enabled");
    if (aiEnabled === false) {
      return NextResponse.json(
        { error: "Fitur AI sedang dinonaktifkan sementara oleh admin." },
        { status: 503 },
      );
    }
  } else if (isProductionMode()) {
    // Production tanpa Supabase = miskonfigurasi; jangan biarkan anon memakai AI.
    return NextResponse.json({ error: "Analisis tidak tersedia." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const captchaOk = await verifyTurnstile(
    (body as { captchaToken?: string }).captchaToken,
    clientIp(request),
  );
  if (!captchaOk) {
    return NextResponse.json(
      { error: "Verifikasi anti-bot gagal. Muat ulang halaman lalu coba lagi." },
      { status: 403 },
    );
  }

  const parsed = AnalyzeInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Teks tugas tidak valid." },
      { status: 422 },
    );
  }

  try {
    const preview = await analyzeTask(parsed.data);
    return NextResponse.json({ preview });
  } catch (error) {
    console.error("[api/ai/analyze]", error);
    return NextResponse.json(
      { error: "Analisis sedang tidak tersedia. Coba lagi." },
      { status: 500 },
    );
  }
}
