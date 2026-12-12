import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { isProductionMode } from "@/lib/app-mode";
import { guard } from "@/lib/http-guard";
import { createIdentitySession, identityMode, identityProvider } from "@/lib/identity";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await guard(request, "identity-start", 10, 600_000);
  if (limited) return limited;

  if (isProductionMode() && identityMode() === "mock") {
    return NextResponse.json({ error: "Verifikasi identitas belum tersedia." }, { status: 503 });
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk memulai verifikasi." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan verifikasi belum dikonfigurasi." }, { status: 503 });
  }

  const provider = identityProvider();
  const inserted = await admin
    .from("identity_sessions")
    .insert({ user_id: user.id, provider, status: "pending" })
    .select("id")
    .single<{ id: string }>();
  if (inserted.error || !inserted.data) {
    return NextResponse.json({ error: "Gagal membuat sesi verifikasi." }, { status: 400 });
  }
  const sessionId = inserted.data.id;

  await admin.rpc("internal_set_identity", {
    p_user_id: user.id,
    p_status: "pending",
    p_provider: provider,
    p_ref: null,
  });

  try {
    const { redirectUrl } = await createIdentitySession({
      userId: user.id,
      sessionId,
      baseUrl: new URL(request.url).origin,
    });
    return NextResponse.json({ sessionId, redirectUrl, mode: identityMode() });
  } catch (error) {
    console.error("[identity/start]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Gagal memulai verifikasi." }, { status: 502 });
  }
}
