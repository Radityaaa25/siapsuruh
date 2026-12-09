import { createHash } from "node:crypto";
import { createAdminSupabase } from "@siapsuruh/db";
import { PublishJob } from "@siapsuruh/validators";
import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const DEFAULT_LAT = -6.9;
const DEFAULT_LNG = 107.6;
const PROMPT_VERSION = "v3.1";
const POLICY_VERSION = "2026-12-b";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const input = body as {
    preview?: Record<string, unknown>;
    description?: string;
    location?: string;
  };
  if (!input.preview || !input.description) {
    return NextResponse.json({ error: "Data pratinjau tidak lengkap." }, { status: 422 });
  }

  const parsed = PublishJob.safeParse({
    ...input.preview,
    description: input.description,
    locationLabel: input.location,
    lat: DEFAULT_LAT,
    lng: DEFAULT_LNG,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tugas tidak valid." },
      { status: 422 },
    );
  }
  const job = parsed.data;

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
  const points = Math.max(8, Math.round(job.priceMax / 12_000));
  const inputHash = createHash("sha256").update(input.description).digest("hex").slice(0, 40);
  const auditBase = {
    input_hash: inputHash,
    model: input.preview.source ?? "fallback",
    prompt_version: PROMPT_VERSION,
    policy_version: POLICY_VERSION,
    latency_ms: null,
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
      lat: String(DEFAULT_LAT),
      lng: String(DEFAULT_LNG),
      area_label: job.locationLabel ?? "Bandung",
      checklist: job.checklist,
      ai_meta: {
        estimatedMinutes: job.estimatedMinutes,
        skills: Array.isArray(input.preview.skills) ? input.preview.skills : [],
        source: input.preview.source ?? "fallback",
      },
    },
    p_audit: { ...auditBase, decision: "ok" },
  });
  if (create.error) {
    return NextResponse.json({ error: create.error.message }, { status: 400 });
  }
  const jobId = create.data as string;

  const safety = job.aiPreview?.safety;
  const injection = (safety?.categories ?? []).some((item) => /inject/i.test(item));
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
      is_safe: safety?.ok ?? true,
      needs_manual_review: safety ? !safety.ok : false,
      injection_suspected: injection,
    },
    p_audit: { ...auditBase, decision: "ok", injection_suspected: injection },
  });
  if (publish.error) {
    return NextResponse.json({ error: publish.error.message }, { status: 400 });
  }

  return NextResponse.json({ jobId, status: publish.data });
}
