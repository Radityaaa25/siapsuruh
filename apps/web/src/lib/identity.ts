import { createHmac, timingSafeEqual } from "node:crypto";

export type IdentityMode = "mock" | "live";

export function identityMode(): IdentityMode {
  return process.env.IDENTITY_MODE === "live" ? "live" : "mock";
}

export function identityProvider(): string {
  return process.env.IDENTITY_PROVIDER ?? "mock";
}

export function identityReturnUrl(base: string, sessionId: string): string {
  return `${base.replace(/\/$/, "")}/profil/verifikasi?session=${sessionId}`;
}

/**
 * Provider-agnostic session creation. In "live" mode call the vendor API
 * documented in IDENTITY_API_URL; without credentials we fall back to the
 * in-app mock page so the flow stays testable.
 */
export async function createIdentitySession(input: {
  userId: string;
  sessionId: string;
  baseUrl: string;
}): Promise<{ redirectUrl: string }> {
  if (identityMode() === "live") {
    const apiUrl = process.env.IDENTITY_API_URL;
    const apiKey = process.env.IDENTITY_API_KEY;
    if (!apiUrl || !apiKey) {
      throw new Error("Kredensial vendor eKYC belum dikonfigurasi.");
    }
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        reference: input.sessionId,
        user_id: input.userId,
        callback_url: `${input.baseUrl.replace(/\/$/, "")}/api/identity/webhook`,
      }),
    });
    if (!response.ok) {
      throw new Error("Vendor eKYC menolak permintaan verifikasi.");
    }
    const data = (await response.json()) as { redirect_url?: string; url?: string };
    const redirectUrl = data.redirect_url ?? data.url;
    if (!redirectUrl) throw new Error("Vendor eKYC tidak mengembalikan URL verifikasi.");
    return { redirectUrl };
  }

  return { redirectUrl: identityReturnUrl(input.baseUrl, input.sessionId) };
}

export function verifyIdentitySignature(rawBody: string, signature: string | null): boolean {
  if (identityMode() === "mock" && !process.env.IDENTITY_WEBHOOK_SECRET) {
    return true;
  }
  const secret = process.env.IDENTITY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = signature.replace(/^sha256=/, "");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
