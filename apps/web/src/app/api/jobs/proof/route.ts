import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard, oversize, UUID_RE } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_BODY = 36 * 1024 * 1024;
const WORKABLE = new Set(["funded", "in_progress", "submitted"]);
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  const limited = await guard(request, "proof", 20, 600_000);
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
    stopId?: string;
    fileName?: string;
    contentType?: string;
    data?: string;
    link?: string;
  };
  const link = input.link?.trim();
  const contentType = input.contentType ?? "";
  const extension = EXT[contentType];
  if (!input.jobId || !UUID_RE.test(input.jobId)) {
    return NextResponse.json({ error: "Tugas tidak valid." }, { status: 422 });
  }
  if (link) {
    let parsedLink: URL;
    try {
      parsedLink = new URL(link);
    } catch {
      return NextResponse.json({ error: "Link bukti tidak valid." }, { status: 422 });
    }
    if (parsedLink.protocol !== "http:" && parsedLink.protocol !== "https:") {
      return NextResponse.json({ error: "Link harus http:// atau https://." }, { status: 422 });
    }
  } else if (!input.data || !extension) {
    return NextResponse.json(
      { error: "Format bukti tidak didukung (JPG/PNG/WebP). Untuk file lain, pakai link." },
      { status: 422 },
    );
  }
  if (input.stopId && !UUID_RE.test(input.stopId)) {
    return NextResponse.json({ error: "Titik lokasi bukti tidak valid." }, { status: 422 });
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
    .select("id,solver_id,status")
    .eq("id", input.jobId)
    .maybeSingle<{ id: string; solver_id: string | null; status: string }>();
  if (job.error || !job.data) {
    return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
  }
  if (job.data.solver_id !== user.id) {
    return NextResponse.json({ error: "Kamu bukan solver tugas ini." }, { status: 403 });
  }
  if (!WORKABLE.has(job.data.status)) {
    return NextResponse.json(
      {
        error:
          "Tugas belum bisa diunggah buktinya. Pastikan pembayaran sudah lunas dan tugas aktif.",
      },
      { status: 409 },
    );
  }

  if (input.stopId) {
    const stop = await admin
      .from("job_stops")
      .select("id")
      .eq("id", input.stopId)
      .eq("job_id", input.jobId)
      .maybeSingle<{ id: string }>();
    if (stop.error || !stop.data) {
      return NextResponse.json(
        { error: "Titik lokasi bukan bagian dari tugas ini." },
        { status: 422 },
      );
    }
  }

  if (link) {
    const insert = await admin.from("job_proofs").insert({
      job_id: input.jobId,
      uploader_id: user.id,
      kind: "file",
      storage_path: link,
      file_name: link.slice(0, 500),
      stop_id: input.stopId ?? null,
    });
    if (insert.error) {
      console.error("[jobs/proof] insert link", insert.error.message);
      return NextResponse.json({ error: "Gagal menyimpan link bukti." }, { status: 400 });
    }
    return NextResponse.json({ path: link });
  }

  const buffer = Buffer.from(input.data ?? "", "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
    return NextResponse.json(
      { error: "Ukuran bukti melebihi 25 MB. Pakai Kirim link." },
      { status: 413 },
    );
  }

  const path = `${input.jobId}/${user.id}-${Date.now()}.${extension}`;
  const upload = await admin.storage
    .from("proofs")
    .upload(path, buffer, { contentType, upsert: false });
  if (upload.error) {
    console.error("[jobs/proof] upload", upload.error.message);
    return NextResponse.json({ error: "Gagal mengunggah bukti." }, { status: 400 });
  }

  const insert = await admin.from("job_proofs").insert({
    job_id: input.jobId,
    uploader_id: user.id,
    kind: "photo",
    storage_path: path,
    file_name: (input.fileName ?? "").slice(0, 200) || null,
    stop_id: input.stopId ?? null,
  });
  if (insert.error) {
    console.error("[jobs/proof] insert", insert.error.message);
    return NextResponse.json({ error: "Gagal menyimpan bukti." }, { status: 400 });
  }

  return NextResponse.json({ path });
}
