import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard, UUID_RE } from "@/lib/http-guard";
import {
  createSnapTransaction,
  midtransConfigured,
  midtransMode,
  midtransSnapJsUrl,
} from "@/lib/midtrans";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limited = await guard(request, "payment-create", 20, 60_000);
  if (limited) return limited;

  if (!midtransConfigured()) {
    return NextResponse.json({ error: "Midtrans belum dikonfigurasi." }, { status: 503 });
  }

  let body: { jobId?: string };
  try {
    body = (await request.json()) as { jobId?: string };
  } catch {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }
  if (!body.jobId || !UUID_RE.test(body.jobId)) {
    return NextResponse.json({ error: "jobId tidak valid." }, { status: 422 });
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
    return NextResponse.json({ error: "Layanan pembayaran belum dikonfigurasi." }, { status: 503 });
  }

  const jobResult = await admin
    .from("micro_jobs")
    .select("id,requester_id,solver_id,title,agreed_price_idr,price_idr,status,payment_method")
    .eq("id", body.jobId)
    .maybeSingle();
  if (jobResult.error) {
    return NextResponse.json({ error: "Gagal memeriksa tugas." }, { status: 400 });
  }
  const job = jobResult.data;
  if (!job || job.requester_id !== user.id) {
    return NextResponse.json({ error: "Tugas tidak ditemukan." }, { status: 404 });
  }
  if (job.payment_method !== "escrow") {
    return NextResponse.json({ error: "Tugas ini bukan escrow." }, { status: 400 });
  }
  if (job.status !== "awaiting_payment") {
    return NextResponse.json(
      { error: `Status tugas bukan awaiting_payment (${job.status}).` },
      { status: 409 },
    );
  }

  const existing = await admin
    .from("payments")
    .select("order_id,snap_token,snap_url,expires_at,status")
    .eq("job_id", job.id)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .maybeSingle();
  if (existing.data?.snap_token) {
    return NextResponse.json({
      orderId: existing.data.order_id,
      token: existing.data.snap_token,
      redirectUrl: existing.data.snap_url,
      expiresAt: existing.data.expires_at,
      snapJsUrl: midtransSnapJsUrl(),
      mode: midtransMode(),
    });
  }

  const amount = Number(job.agreed_price_idr ?? job.price_idr);
  const orderId = `${job.id}.${Date.now().toString(36)}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  let charge: { token: string; redirectUrl: string };
  try {
    charge = await createSnapTransaction({
      orderId,
      amount,
      title: job.title,
      customerEmail: user.email ?? undefined,
    });
  } catch (error) {
    console.error("[payments/create]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Gagal membuat pembayaran." }, { status: 502 });
  }

  const inserted = await admin.from("payments").insert({
    job_id: job.id,
    requester_id: job.requester_id,
    solver_id: job.solver_id,
    provider: "midtrans",
    order_id: orderId,
    amount_idr: amount,
    status: "pending",
    snap_token: charge.token,
    snap_url: charge.redirectUrl,
    expires_at: expiresAt,
  });
  if (inserted.error) {
    return NextResponse.json({ error: "Gagal menyimpan pembayaran." }, { status: 400 });
  }

  return NextResponse.json({
    orderId,
    token: charge.token,
    redirectUrl: charge.redirectUrl,
    expiresAt,
    snapJsUrl: midtransSnapJsUrl(),
    mode: midtransMode(),
  });
}
