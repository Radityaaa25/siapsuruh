import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard } from "@/lib/http-guard";
import { verifyIdentitySignature } from "@/lib/identity";

export const runtime = "nodejs";

const STATUSES = new Set(["verified", "rejected", "expired", "pending"]);
const MAX_BODY = 16 * 1024;

export async function POST(request: Request) {
  const limited = await guard(request, "identity-webhook", 120, 60_000);
  if (limited) return limited;

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY) {
    return NextResponse.json({ error: "Body terlalu besar." }, { status: 413 });
  }
  const signature =
    request.headers.get("x-siapsuruh-signature") ?? request.headers.get("x-callback-signature");
  if (!verifyIdentitySignature(raw, signature)) {
    return NextResponse.json({ error: "Signature tidak valid." }, { status: 401 });
  }

  let body: { provider_ref?: string; reference?: string; status?: string };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body bukan JSON." }, { status: 400 });
  }

  if (!body.status || !STATUSES.has(body.status)) {
    return NextResponse.json({ error: "Status tidak valid." }, { status: 422 });
  }
  const reference = body.provider_ref ?? body.reference;
  if (!reference) {
    return NextResponse.json({ error: "Sesi verifikasi tidak ditemukan." }, { status: 404 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan verifikasi belum dikonfigurasi." }, { status: 503 });
  }

  const session = await admin
    .from("identity_sessions")
    .select("id,user_id,provider")
    .eq("id", reference)
    .maybeSingle<{ id: string; user_id: string; provider: string }>();
  if (session.error) {
    return NextResponse.json({ error: "Gagal memeriksa sesi verifikasi." }, { status: 400 });
  }
  if (!session.data) {
    return NextResponse.json({ error: "Sesi verifikasi tidak ditemukan." }, { status: 404 });
  }
  const userId = session.data.user_id;
  const provider = session.data.provider;

  const result = await admin.rpc("internal_set_identity", {
    p_user_id: userId,
    p_status: body.status,
    p_provider: provider,
    p_ref: reference,
  });
  if (result.error) {
    return NextResponse.json({ error: "Gagal menyimpan status verifikasi." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
