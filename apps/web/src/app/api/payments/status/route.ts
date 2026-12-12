import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard } from "@/lib/http-guard";
import { fetchMidtransStatus, type MidtransStatus, paymentOutcome } from "@/lib/midtrans";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const limited = await guard(request, "payment-status", 60, 60_000);
  if (limited) return limited;

  const orderId = new URL(request.url).searchParams.get("orderId");
  if (!orderId) {
    return NextResponse.json({ error: "orderId wajib." }, { status: 422 });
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

  const paymentResult = await admin
    .from("payments")
    .select("order_id,status,requester_id,solver_id")
    .eq("order_id", orderId)
    .maybeSingle();
  if (paymentResult.error) {
    return NextResponse.json({ error: "Gagal memeriksa pembayaran." }, { status: 400 });
  }
  const payment = paymentResult.data;
  if (!payment || (payment.requester_id !== user.id && payment.solver_id !== user.id)) {
    return NextResponse.json({ error: "Pembayaran tidak ditemukan." }, { status: 404 });
  }
  if (payment.status !== "pending") {
    return NextResponse.json({ status: payment.status });
  }

  let status: MidtransStatus;
  try {
    status = await fetchMidtransStatus(orderId);
  } catch {
    return NextResponse.json({ error: "Gagal mengecek status pembayaran." }, { status: 502 });
  }

  const outcome = paymentOutcome(status);
  const rawPayload = {
    transaction_status: status.transaction_status,
    fraud_status: status.fraud_status,
    transaction_id: status.transaction_id,
  };

  if (outcome === "paid") {
    const result = await admin.rpc("internal_mark_payment_paid", {
      p_order_id: orderId,
      p_provider_ref: status.transaction_id ?? null,
      p_raw: rawPayload,
    });
    if (result.error)
      return NextResponse.json({ error: "Gagal memproses pembayaran." }, { status: 400 });
    return NextResponse.json({ status: result.data });
  }
  if (outcome === "expire" || outcome === "failed") {
    const result = await admin.rpc("internal_mark_payment_failed", {
      p_order_id: orderId,
      p_status: status.transaction_status ?? "failed",
      p_raw: rawPayload,
    });
    if (result.error)
      return NextResponse.json({ error: "Gagal memproses pembayaran." }, { status: 400 });
    return NextResponse.json({ status: result.data });
  }
  if (outcome === "refund") {
    // Needs manual reconciliation; report the stored status unchanged.
    return NextResponse.json({ status: payment.status });
  }

  return NextResponse.json({ status: "pending" });
}
