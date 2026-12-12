import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { isDemoMode } from "@/lib/app-mode";
import { guard, UUID_RE } from "@/lib/http-guard";
import { identityMode } from "@/lib/identity";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isDemoMode() || identityMode() !== "mock") {
    return NextResponse.json({ error: "Tidak tersedia." }, { status: 404 });
  }
  const limited = await guard(request, "identity-mock", 20, 600_000);
  if (limited) return limited;

  let body: { sessionId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body bukan JSON." }, { status: 400 });
  }
  if (!body.sessionId || !UUID_RE.test(body.sessionId)) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 422 });
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan verifikasi belum dikonfigurasi." }, { status: 503 });
  }

  const session = await admin
    .from("identity_sessions")
    .select("id,user_id,status")
    .eq("id", body.sessionId)
    .maybeSingle<{ id: string; user_id: string; status: string }>();
  if (session.error || !session.data || session.data.user_id !== user.id) {
    return NextResponse.json({ error: "Sesi tidak ditemukan." }, { status: 404 });
  }

  const result = await admin.rpc("internal_set_identity", {
    p_user_id: user.id,
    p_status: "verified",
    p_provider: "mock",
    p_ref: body.sessionId,
  });
  if (result.error) {
    console.error("[identity/mock] complete", result.error.message);
    return NextResponse.json({ error: "Gagal menyelesaikan verifikasi." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
