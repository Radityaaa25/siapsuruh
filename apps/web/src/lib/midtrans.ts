import { createHash, timingSafeEqual } from "node:crypto";

type MidtransEnv = "sandbox" | "production";

const BASES: Record<MidtransEnv, { snap: string; api: string }> = {
  sandbox: {
    snap: "https://app.sandbox.midtrans.com",
    api: "https://api.sandbox.midtrans.com",
  },
  production: {
    snap: "https://app.midtrans.com",
    api: "https://api.midtrans.com",
  },
};

export function midtransMode(): MidtransEnv {
  return process.env.MIDTRANS_ENV === "production" ? "production" : "sandbox";
}

function base() {
  return BASES[midtransMode()];
}

/** Public Snap JS URL the browser should load for the active environment. */
export function midtransSnapJsUrl(): string {
  return `${base().snap}/snap/snap.js`;
}

export function midtransConfigured() {
  return Boolean(process.env.MIDTRANS_SERVER_KEY);
}

function serverKey() {
  const key = process.env.MIDTRANS_SERVER_KEY;
  if (!key) throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi.");
  return key;
}

function authHeader() {
  return `Basic ${Buffer.from(`${serverKey()}:`).toString("base64")}`;
}

export type SnapChargeInput = {
  orderId: string;
  amount: number;
  title: string;
  customerName?: string;
  customerEmail?: string;
};

export async function createSnapTransaction(input: SnapChargeInput) {
  const response = await fetch(`${base().snap}/snap/v1/transactions`, {
    method: "POST",
    headers: {
      Authorization: authHeader(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      item_details: [
        {
          id: input.orderId.slice(0, 40),
          price: input.amount,
          quantity: 1,
          name: input.title.slice(0, 48),
        },
      ],
      customer_details: {
        first_name: input.customerName?.slice(0, 40) || "Requester",
        email: input.customerEmail,
      },
      credit_card: { secure: true },
      expiry: { unit: "minutes", duration: 15 },
    }),
  });

  const data = (await response.json()) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  };
  if (!response.ok || !data.token) {
    throw new Error(data.error_messages?.[0] ?? "Gagal membuat transaksi Midtrans.");
  }
  return { token: data.token, redirectUrl: data.redirect_url ?? "" };
}

export type MidtransStatus = {
  transaction_status?: string;
  fraud_status?: string;
  transaction_id?: string;
  order_id?: string;
};

export async function fetchMidtransStatus(orderId: string): Promise<MidtransStatus> {
  const response = await fetch(`${base().api}/v2/${encodeURIComponent(orderId)}/status`, {
    headers: { Authorization: authHeader(), Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Gagal mengecek status pembayaran.");
  }
  return (await response.json()) as MidtransStatus;
}

export function verifyMidtransSignature(payload: {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
}) {
  if (
    !payload.order_id ||
    !payload.status_code ||
    !payload.gross_amount ||
    !payload.signature_key
  ) {
    return false;
  }
  const expected = createHash("sha512")
    .update(`${payload.order_id}${payload.status_code}${payload.gross_amount}${serverKey()}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(payload.signature_key, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type MidtransOutcome = "paid" | "pending" | "expire" | "failed" | "refund";

export function paymentOutcome(status: MidtransStatus): MidtransOutcome {
  const transaction = status.transaction_status ?? "";
  if (transaction === "capture" || transaction === "settlement") {
    if (status.fraud_status === "challenge") return "pending";
    if (status.fraud_status === "deny") return "failed";
    return "paid";
  }
  if (transaction === "pending") return "pending";
  if (transaction === "expire") return "expire";
  if (
    transaction === "refund" ||
    transaction === "partial_refund" ||
    transaction === "chargeback" ||
    transaction === "partial_chargeback"
  ) {
    return "refund";
  }
  return "failed";
}
