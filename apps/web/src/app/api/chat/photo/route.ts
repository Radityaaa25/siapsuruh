import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard, oversize, UUID_RE } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_BODY = 16 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  const limited = await guard(request, "chat-photo", 30, 600_000);
  if (limited) return limited;
  if (oversize(request, MAX_BODY)) {
    return NextResponse.json({ error: "Ukuran foto melebihi batas." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const input = body as { jobId?: string; contentType?: string; data?: string };
  const extension = EXT[input.contentType ?? ""];
  if (!input.jobId || !UUID_RE.test(input.jobId) || !input.data || !extension) {
    return NextResponse.json(
      { error: "Format foto tidak didukung (JPG/PNG/WebP)." },
      { status: 422 },
    );
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk mengirim foto." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan chat belum dikonfigurasi." }, { status: 503 });
  }

  const job = await admin
    .from("micro_jobs")
    .select("id,requester_id,solver_id")
    .eq("id", input.jobId)
    .maybeSingle<{ id: string; requester_id: string; solver_id: string | null }>();
  if (job.error || !job.data) {
    return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
  }
  if (job.data.requester_id !== user.id && job.data.solver_id !== user.id) {
    return NextResponse.json({ error: "Kamu bukan bagian dari tugas ini." }, { status: 403 });
  }

  const buffer = Buffer.from(input.data, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "Ukuran foto melebihi 8 MB." }, { status: 413 });
  }

  const path = `${input.jobId}/chat-${user.id}-${Date.now()}.${extension}`;
  const upload = await admin.storage
    .from("chat")
    .upload(path, buffer, { contentType: input.contentType ?? "image/jpeg", upsert: false });
  if (upload.error) {
    console.error("[chat/photo] upload", upload.error.message);
    return NextResponse.json({ error: "Gagal mengunggah foto." }, { status: 400 });
  }

  return NextResponse.json({ path });
}
