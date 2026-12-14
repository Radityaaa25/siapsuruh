import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { UUID_RE } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ProofRow = {
  id: string;
  job_id: string;
  uploader_id: string;
  kind: string;
  storage_path: string;
  file_name: string | null;
};

type JobRow = {
  id: string;
  requester_id: string;
  solver_id: string | null;
  status: string;
};

function safeFileName(name: string | null): string {
  const base = (name ?? "bukti")
    .replace(/[^\w.\- ]+/g, "_")
    .trim()
    .slice(0, 120);
  return base || "bukti.jpg";
}

const PREVIEW_MAX_WIDTH = 1280;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function watermarkPreview(buffer: Buffer, label: string): Promise<Buffer> {
  const input = sharp(buffer, { failOn: "error", limitInputPixels: 64_000_000 }).rotate();
  const meta = await input.metadata();
  const width = meta.width ?? 0;
  const resized = width > PREVIEW_MAX_WIDTH ? input.resize({ width: PREVIEW_MAX_WIDTH }) : input;
  const resizedBuffer = await resized.toBuffer();
  const finalMeta = await sharp(resizedBuffer).metadata();
  const finalWidth = finalMeta.width ?? PREVIEW_MAX_WIDTH;
  const finalHeight = finalMeta.height ?? PREVIEW_MAX_WIDTH;
  const shortLabel = label.length > 28 ? `${label.slice(0, 27)}…` : label;
  const text = escapeXml(`PRATINJAU · ${shortLabel}`);
  const patternWidth = Math.max(300, Math.min(540, Math.round(finalWidth * 0.6)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${finalWidth}" height="${finalHeight}">
  <defs>
    <pattern id="wm" width="${patternWidth}" height="100" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
      <text x="0" y="56" font-family="sans-serif" font-size="16" font-weight="700" fill="#ffffff" fill-opacity="0.7" stroke="#111827" stroke-opacity="0.5" stroke-width="0.7" paint-order="stroke">${text}</text>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#wm)"/>
</svg>`;
  return sharp(resizedBuffer)
    .composite([{ input: Buffer.from(svg) }])
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer();
}

function contentTypeFor(storagePath: string, reported: string | undefined): string {
  if (reported && reported !== "application/octet-stream") return reported;
  const extension = storagePath.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return "application/octet-stream";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const proofId = url.searchParams.get("proofId") ?? "";
  const download = url.searchParams.get("download") === "1";

  if (!UUID_RE.test(proofId)) {
    return NextResponse.json({ error: "Bukti tidak valid." }, { status: 422 });
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk melihat bukti." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan bukti belum dikonfigurasi." }, { status: 503 });
  }

  const proof = await admin
    .from("job_proofs")
    .select("id,job_id,uploader_id,kind,storage_path,file_name")
    .eq("id", proofId)
    .maybeSingle<ProofRow>();
  if (proof.error || !proof.data) {
    return NextResponse.json({ error: "Bukti tidak ditemukan." }, { status: 404 });
  }
  if (/^https?:\/\//i.test(proof.data.storage_path)) {
    return NextResponse.json(
      { error: "Bukti berupa tautan tidak bisa dipratinjau di sini." },
      { status: 404 },
    );
  }

  const job = await admin
    .from("micro_jobs")
    .select("id,requester_id,solver_id,status")
    .eq("id", proof.data.job_id)
    .maybeSingle<JobRow>();
  if (job.error || !job.data) {
    return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
  }
  const isParty = job.data.requester_id === user.id || job.data.solver_id === user.id;
  if (!isParty) {
    return NextResponse.json({ error: "Kamu bukan bagian dari tugas ini." }, { status: 403 });
  }
  if (download && job.data.status !== "completed") {
    return NextResponse.json(
      { error: "Hasil bisa diunduh setelah tugas dikonfirmasi selesai." },
      { status: 403 },
    );
  }

  const object = await admin.storage.from("proofs").download(proof.data.storage_path);
  if (object.error || !object.data) {
    console.error("[jobs/proof-file] download", object.error?.message ?? "empty");
    return NextResponse.json({ error: "Berkas bukti tidak tersedia." }, { status: 404 });
  }

  const fileName = safeFileName(proof.data.file_name);
  const completed = job.data.status === "completed";

  if (!completed) {
    let preview: Buffer;
    try {
      preview = await watermarkPreview(Buffer.from(await object.data.arrayBuffer()), fileName);
    } catch (error) {
      console.error("[jobs/proof-file] watermark", error);
      return NextResponse.json(
        { error: "Pratinjau bukti tidak tersedia. Coba lagi nanti." },
        { status: 422 },
      );
    }
    return new NextResponse(new Uint8Array(preview), {
      status: 200,
      headers: {
        "content-type": "image/jpeg",
        "content-disposition": `inline; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "cache-control": "private, no-store, max-age=0",
        "x-content-type-options": "nosniff",
        "x-proof-preview": "watermarked",
      },
    });
  }

  const buffer = Buffer.from(await object.data.arrayBuffer());
  const disposition = download ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "content-type": contentTypeFor(proof.data.storage_path, object.data.type),
      "content-disposition": `${disposition}; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}
