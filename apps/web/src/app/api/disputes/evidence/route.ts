import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard, oversize, UUID_RE } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_BODY = 22 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const EVIDENCE_STATUSES = new Set(["submitted", "completed", "cancelled"]);

export async function POST(request: Request) {
  const limited = await guard(request, "dispute-evidence", 20, 600_000);
  if (limited) return limited;
  if (oversize(request, MAX_BODY)) {
    return NextResponse.json({ error: "Ukuran bukti melebihi batas." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const input = body as {
    jobId?: string;
    fileName?: string;
    contentType?: string;
    data?: string;
  };
  const contentType = input.contentType ?? "";
  const extension = EXT[contentType];
  if (!input.jobId || !UUID_RE.test(input.jobId)) {
    return NextResponse.json({ error: "Tugas tidak valid." }, { status: 422 });
  }
  if (!input.data || !extension) {
    return NextResponse.json(
      { error: "Bukti harus berupa gambar JPG, PNG, atau WebP." },
      { status: 422 },
    );
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk mengunggah bukti." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan bukti belum dikonfigurasi." }, { status: 503 });
  }

  const job = await admin
    .from("micro_jobs")
    .select("id,requester_id,status")
    .eq("id", input.jobId)
    .maybeSingle<{ id: string; requester_id: string; status: string }>();
  if (job.error || !job.data) {
    return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
  }
  if (job.data.requester_id !== user.id) {
    return NextResponse.json({ error: "Kamu bukan requester tugas ini." }, { status: 403 });
  }
  if (!EVIDENCE_STATUSES.has(job.data.status)) {
    return NextResponse.json(
      { error: "Bukti sengketa bisa diunggah setelah pekerjaan dikirim." },
      { status: 409 },
    );
  }

  const buffer = Buffer.from(input.data, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "Ukuran bukti melebihi 15 MB." }, { status: 413 });
  }

  const path = `${input.jobId}/dispute-${user.id}-${Date.now()}.${extension}`;
  const upload = await admin.storage
    .from("proofs")
    .upload(path, buffer, { contentType, upsert: false });
  if (upload.error) {
    console.error("[disputes/evidence] upload", upload.error.message);
    return NextResponse.json({ error: "Gagal mengunggah bukti." }, { status: 400 });
  }

  const insert = await admin.from("job_proofs").insert({
    job_id: input.jobId,
    uploader_id: user.id,
    kind: "photo",
    storage_path: path,
    file_name: (input.fileName ?? "").slice(0, 200) || "Bukti sengketa",
  });
  if (insert.error) {
    console.error("[disputes/evidence] insert", insert.error.message);
    return NextResponse.json({ error: "Gagal menyimpan bukti." }, { status: 400 });
  }

  return NextResponse.json({ path });
}
