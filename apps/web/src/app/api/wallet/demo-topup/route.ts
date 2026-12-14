import { randomUUID } from "node:crypto";
import { createAdminSupabase } from "@siapsuruh/db";
import { NextResponse } from "next/server";
import { isDemoMode } from "@/lib/app-mode";
import {
  DEMO_TOPUP_CHANNELS,
  DEMO_TOPUP_MAX_IDR,
  DEMO_TOPUP_MIN_IDR,
  isDemoTopupMethod,
} from "@/lib/demo-wallet";
import { guard, readJson } from "@/lib/http-guard";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BODY = 2 * 1024;
const MAX_RETRIES = 4;

type Body = {
  amount?: number | string;
  method?: string;
  channel?: string;
  idempotencyKey?: string;
};

function cleanKey(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80);
}

export async function POST(request: Request) {
  const limited = await guard(request, "wallet-demo-topup", 20, 60_000);
  if (limited) return limited;

  if (!isDemoMode()) {
    return NextResponse.json(
      { error: "Top up simulasi hanya tersedia di mode demo." },
      { status: 403 },
    );
  }

  const parsed = await readJson<Body>(request, MAX_BODY);
  if ("error" in parsed) {
    return NextResponse.json({ error: "Body harus berupa JSON." }, { status: 400 });
  }

  const amount = Math.round(Number(parsed.data.amount));
  if (!Number.isFinite(amount) || amount < DEMO_TOPUP_MIN_IDR || amount > DEMO_TOPUP_MAX_IDR) {
    return NextResponse.json(
      {
        error: `Nominal top up harus antara Rp${DEMO_TOPUP_MIN_IDR.toLocaleString("id-ID")} dan Rp${DEMO_TOPUP_MAX_IDR.toLocaleString("id-ID")}.`,
      },
      { status: 422 },
    );
  }
  if (!isDemoTopupMethod(parsed.data.method)) {
    return NextResponse.json({ error: "Metode pembayaran tidak dikenal." }, { status: 422 });
  }
  const method = parsed.data.method;
  const channel =
    typeof parsed.data.channel === "string" &&
    DEMO_TOPUP_CHANNELS[method].includes(parsed.data.channel)
      ? parsed.data.channel
      : DEMO_TOPUP_CHANNELS[method][0];

  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  if (!user) {
    return NextResponse.json({ error: "Harus masuk untuk top up." }, { status: 401 });
  }

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return NextResponse.json({ error: "Layanan dompet belum dikonfigurasi." }, { status: 503 });
  }

  const customKey = cleanKey(parsed.data.idempotencyKey);
  const idempotencyKey = `demo-topup:${user.id}:${customKey || randomUUID()}`;

  const existing = await admin
    .from("wallet_transactions")
    .select("amount_idr,balance_after_idr")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existing.error) {
    return NextResponse.json({ error: "Gagal memeriksa transaksi." }, { status: 400 });
  }
  if (existing.data) {
    return NextResponse.json({
      orderId: idempotencyKey,
      method,
      channel,
      amount: Number(existing.data.amount_idr),
      balance: Number(existing.data.balance_after_idr),
      duplicate: true,
    });
  }

  let balance = 0;
  let escrow = 0;
  let credited = false;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const account = await admin
      .from("user_accounts")
      .select("wallet_balance_idr,escrow_balance_idr")
      .eq("user_id", user.id)
      .maybeSingle();
    if (account.error) {
      return NextResponse.json({ error: "Gagal membaca saldo." }, { status: 400 });
    }
    if (!account.data) {
      return NextResponse.json(
        { error: "Akun dompet belum siap. Coba muat ulang." },
        { status: 409 },
      );
    }

    const current = Number(account.data.wallet_balance_idr) || 0;
    const next = current + amount;
    const updated = await admin
      .from("user_accounts")
      .update({ wallet_balance_idr: next })
      .eq("user_id", user.id)
      .eq("wallet_balance_idr", current)
      .select("wallet_balance_idr,escrow_balance_idr")
      .maybeSingle();
    if (updated.error) {
      return NextResponse.json({ error: "Gagal menambah saldo." }, { status: 400 });
    }
    if (updated.data) {
      balance = Number(updated.data.wallet_balance_idr);
      escrow = Number(updated.data.escrow_balance_idr);
      credited = true;
      break;
    }
  }

  if (!credited) {
    return NextResponse.json(
      { error: "Saldo sedang berubah. Coba lagi sebentar." },
      { status: 409 },
    );
  }

  const ledger = await admin.from("wallet_transactions").insert({
    user_id: user.id,
    tx_type: "topup",
    amount_idr: amount,
    escrow_delta_idr: 0,
    balance_after_idr: balance,
    escrow_after_idr: escrow,
    idempotency_key: idempotencyKey,
  });
  if (ledger.error) {
    // Compensate so a retried request with the same key cannot double-credit.
    await admin
      .from("user_accounts")
      .update({ wallet_balance_idr: balance - amount })
      .eq("user_id", user.id)
      .eq("wallet_balance_idr", balance);
    return NextResponse.json({ error: "Gagal mencatat transaksi." }, { status: 409 });
  }

  await admin.from("notifications").insert({
    user_id: user.id,
    kind: "topup",
    payload: {
      title: "Top up demo berhasil",
      amount_idr: amount,
      method,
      channel,
      demo: true,
    },
  });

  return NextResponse.json({
    orderId: idempotencyKey,
    method,
    channel,
    amount,
    balance,
  });
}
