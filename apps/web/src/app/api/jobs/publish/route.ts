import { createHash } from "node:crypto";
import { prefilterSafety } from "@siapsuruh/ai";
import { createAdminSupabase } from "@siapsuruh/db";
import { PublishJob } from "@siapsuruh/validators";
import { NextResponse } from "next/server";
import { guard, readJson } from "@/lib/http-guard";
import { rewardPoints } from "@/lib/job-meta";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const DEFAULT_LAT = -6.9;
const DEFAULT_LNG = 107.6;
const PROMPT_VERSION = "v3.1";
const POLICY_VERSION = "2026-12-b";
const MAX_BODY = 12 * 1024 * 1024;

export async function POST(request: Request) {
  const limited = await guard(request, "publish", 10, 600_000);
  if (limited) return limited;

  const parsedBody = await readJson<{
    preview?: Record<string, unknown>;
    description?: string;
    location?: string | { label?: string; lat?: number; lng?: number };
    paymentMethod?: "escrow" | "cod";
    stops?: unknown;
    photos?: string[];
  }>(request, MAX_BODY);
  if ("error" in parsedBody) {
    return NextResponse.json(
      {
        error:
          parsedBody.error === "too_large"
            ? "Ukuran unggahan tugas melebihi batas."
            : "Body harus berupa JSON.",
      },
      { status: parsedBody.error === "too_large" ? 413 : 400 },
    );
  }
  const input = parsedBody.data;
  if (!input.preview || !input.description) {
    return NextResponse.json({ error: "Data pratinjau tidak lengkap." }, { status: 422 });
  }

  const place = typeof input.location === "string" ? { label: input.location } : input.location;
  const lat = typeof place?.lat === "number" ? place.lat : DEFAULT_LAT;
  const lng = typeof place?.lng === "number" ? place.lng : DEFAULT_LNG;

  const parsed = PublishJob.safeParse({
    ...input.preview,
    aiPreview: input.preview,
    description: input.description,
    locationLabel: place?.label,
    lat,
    lng,
    paymentMethod: input.paymentMethod ?? "escrow",
    stops: input.stops,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tugas tidak valid." },
      { status: 422 },
    );
  }
  const job = parsed.data;
  if (job.stops && job.mode !== "offline") {
    return NextResponse.json(
      { error: "Rute dua lokasi hanya untuk tugas offline." },
      { status: 422 },
    );
  }

  const prefilter = prefilterSafety(job.description);
  if (!prefilter.ok) {
    return NextResponse.json(
      { error: prefilter.reason ?? "Permintaan ini tidak diizinkan." },
      { status: 422 },
    );
  }

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk menerbitkan tugas." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan tugas belum dikonfigurasi." }, { status: 503 });
  }

  const price = Math.round((job.priceMin + job.priceMax) / 2_000) * 1_000;
  const points = rewardPoints(job.estimatedMinutes);
  const inputHash = createHash("sha256").update(input.description).digest("hex").slice(0, 40);
  const auditBase = {
    input_hash: inputHash,
    model: input.preview.source ?? "fallback",
    prompt_version: PROMPT_VERSION,
    policy_version: POLICY_VERSION,
    latency_ms: null,
  };
  const aiMeta = {
    estimatedMinutes: job.estimatedMinutes,
    skills: Array.isArray(input.preview.skills) ? input.preview.skills : [],
    source: input.preview.source ?? "fallback",
  };

  const create = await admin.rpc("internal_create_job", {
    p_requester_id: user.id,
    p_payload: {
      title: job.title,
      description: job.description,
      job_mode: job.mode,
      category: job.category,
      price_idr: String(price),
      reward_points: String(points),
      lat: String(lat),
      lng: String(lng),
      area_label: job.locationLabel ?? "Bandung",
      checklist: job.checklist,
      ai_meta: aiMeta,
      payment_method: job.paymentMethod,
    },
    p_audit: { ...auditBase, decision: "ok" },
  });
  if (create.error) {
    return NextResponse.json({ error: "Gagal membuat tugas." }, { status: 400 });
  }
  const jobId = create.data as string;

  if (job.stops?.length) {
    const stops = await admin.rpc("internal_set_job_stops", {
      p_job_id: jobId,
      p_stops: job.stops.map((stop) => ({
        kind: stop.kind,
        label: stop.label,
        area: stop.area ?? job.locationLabel ?? null,
        address: stop.address,
        lat: stop.lat,
        lng: stop.lng,
        notes: stop.notes ?? null,
      })),
    });
    if (stops.error) {
      return NextResponse.json({ error: "Gagal menyimpan lokasi rute." }, { status: 400 });
    }
  }

  const safety = job.aiPreview?.safety;
  const injection = (safety?.categories ?? []).some((item) => /inject/i.test(item));
  const isSafe = safety?.ok ?? false;
  const publish = await admin.rpc("internal_publish_job", {
    p_job_id: jobId,
    p_final: {
      title: job.title,
      description: job.description,
      job_mode: job.mode,
      category: job.category,
      price_idr: String(price),
      reward_points: String(points),
      checklist: job.checklist,
    },
    p_safety: {
      is_safe: isSafe,
      needs_manual_review: !isSafe,
      injection_suspected: injection,
    },
    p_audit: { ...auditBase, decision: isSafe ? "ok" : "review", injection_suspected: injection },
  });
  if (publish.error) {
    return NextResponse.json({ error: "Gagal menerbitkan tugas." }, { status: 400 });
  }

  const photoPaths: string[] = [];
  for (const [index, photo] of (input.photos ?? []).slice(0, 3).entries()) {
    const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(photo);
    const [, mime, data] = match ?? [];
    if (!mime || !data) continue;
    const extension = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const path = `${jobId}/posting-${index}.${extension}`;
    const upload = await admin.storage
      .from("proofs")
      .upload(path, Buffer.from(data, "base64"), { contentType: mime, upsert: true });
    if (upload.error) {
      console.error("[jobs/publish] photo upload", upload.error.message);
      continue;
    }
    photoPaths.push(path);
  }
  if (photoPaths.length) {
    const update = await admin
      .from("micro_jobs")
      .update({ ai_meta: { ...aiMeta, posting_photos: photoPaths } })
      .eq("id", jobId);
    if (update.error) console.error("[jobs/publish] photo metadata", update.error.message);
  }

  return NextResponse.json({ jobId, status: publish.data });
}
