import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { verifyIdentitySignature } from "@/lib/identity";

export const runtime = "nodejs";

const STATUSES = new Set(["verified", "rejected", "expired", "pending"]);

export async function POST(request: Request) {
  const raw = await request.text();
  const signature =
    request.headers.get("x-siapsuruh-signature") ?? request.headers.get("x-callback-signature");
  if (!verifyIdentitySignature(raw, signature)) {
    return NextResponse.json({ error: "Signature tidak valid." }, { status: 401 });
  }

  let body: { provider_ref?: string; reference?: string; status?: string; user_id?: string };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body bukan JSON." }, { status: 400 });
  }

  if (!body.status || !STATUSES.has(body.status)) {
    return NextResponse.json({ error: "Status tidak valid." }, { status: 422 });
  }
  const reference = body.provider_ref ?? body.reference;

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan verifikasi belum dikonfigurasi." }, { status: 503 });
  }

  let userId = body.user_id ?? null;
  let provider = "mock";
  if (reference) {
    const session = await admin
      .from("identity_sessions")
      .select("id,user_id,provider")
      .eq("id", reference)
      .maybeSingle<{ id: string; user_id: string; provider: string }>();
    if (session.error) {
      return NextResponse.json({ error: session.error.message }, { status: 400 });
    }
    if (session.data) {
      userId = session.data.user_id;
      provider = session.data.provider;
    }
  }
  if (!userId) {
    return NextResponse.json({ error: "Sesi verifikasi tidak ditemukan." }, { status: 404 });
  }

  const result = await admin.rpc("internal_set_identity", {
    p_user_id: userId,
    p_status: body.status,
    p_provider: provider,
    p_ref: reference ?? null,
  });
  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
