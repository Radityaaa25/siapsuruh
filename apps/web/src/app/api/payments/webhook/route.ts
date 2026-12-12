import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { guard, readJson } from "@/lib/http-guard";
import { paymentOutcome, verifyMidtransSignature } from "@/lib/midtrans";

export const runtime = "nodejs";

const MAX_BODY = 32 * 1024;

type Payload = {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  transaction_id?: string;
};

export async function POST(request: Request) {
  const limited = await guard(request, "payments-webhook", 120, 60_000);
  if (limited) return limited;

  const parsed = await readJson<Payload>(request, MAX_BODY);
  if ("error" in parsed) {
    return NextResponse.json(
      { error: parsed.error === "too_large" ? "Body terlalu besar." : "Body harus JSON." },
      { status: parsed.error === "too_large" ? 413 : 400 },
    );
  }
  const body = parsed.data;

  if (!verifyMidtransSignature(body)) {
    return NextResponse.json({ error: "Signature tidak valid." }, { status: 401 });
  }
  if (!body.order_id) {
    return NextResponse.json({ error: "order_id wajib." }, { status: 422 });
  }

  const outcome = paymentOutcome(body);
  if (outcome === "pending") {
    return NextResponse.json({ ok: true, status: "pending" });
  }
  // Refunds/chargebacks need manual reconciliation; acknowledge so Midtrans
  // stops retrying, but do not silently reverse escrow here.
  if (outcome === "refund") {
    return NextResponse.json({ ok: true, status: "refund" });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan pembayaran belum dikonfigurasi." }, { status: 503 });
  }

  const payment = await admin
    .from("payments")
    .select("amount_idr")
    .eq("order_id", body.order_id)
    .maybeSingle<{ amount_idr: number }>();
  if (payment.error) {
    return NextResponse.json({ error: "Gagal memeriksa pembayaran." }, { status: 400 });
  }
  if (!payment.data) {
    return NextResponse.json({ error: "Pembayaran tidak ditemukan." }, { status: 404 });
  }
  if (Number(body.gross_amount) !== payment.data.amount_idr) {
    return NextResponse.json({ error: "Nominal pembayaran tidak cocok." }, { status: 400 });
  }

  const rawPayload = {
    transaction_status: body.transaction_status,
    fraud_status: body.fraud_status,
    transaction_id: body.transaction_id,
    gross_amount: body.gross_amount,
  };

  if (outcome === "paid") {
    const result = await admin.rpc("internal_mark_payment_paid", {
      p_order_id: body.order_id,
      p_provider_ref: body.transaction_id ?? null,
      p_raw: rawPayload,
    });
    if (result.error) {
      return NextResponse.json({ error: "Gagal menandai pembayaran." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, status: result.data });
  }

  const result = await admin.rpc("internal_mark_payment_failed", {
    p_order_id: body.order_id,
    p_status: body.transaction_status ?? "failed",
    p_raw: rawPayload,
  });
  if (result.error) {
    return NextResponse.json({ error: "Gagal menandai pembayaran." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, status: result.data });
}
