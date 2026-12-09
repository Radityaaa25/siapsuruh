import { analyzeTask } from "@siapsuruh/ai";
import { AnalyzeInput } from "@siapsuruh/validators";
import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await getServerSupabase();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Harus masuk untuk menganalisis tugas." }, { status: 401 });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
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
