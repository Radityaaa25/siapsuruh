const STORAGE_KEY = "siapsuruh.admin.totp-secrets.v1";

type SecretMap = Record<string, string>;

function base32Decode(input: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input
    .toUpperCase()
    .replace(/=+$/g, "")
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

export async function generateTotp(
  secret: string,
  options?: { timestamp?: number; period?: number; digits?: number },
): Promise<string> {
  const period = options?.period ?? 30;
  const digits = options?.digits ?? 6;
  const timestamp = options?.timestamp ?? Date.now();
  const counter = Math.floor(timestamp / 1000 / period);

  const key = base32Decode(secret);
  const counterBuffer = new ArrayBuffer(8);
  const view = new DataView(counterBuffer);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, counterBuffer));
  const byte = (index: number) => mac[index] ?? 0;
  const offset = byte(mac.length - 1) & 0x0f;
  const binary =
    ((byte(offset) & 0x7f) << 24) |
    ((byte(offset + 1) & 0xff) << 16) |
    ((byte(offset + 2) & 0xff) << 8) |
    (byte(offset + 3) & 0xff);
  return (binary % 10 ** digits).toString().padStart(digits, "0");
}

function readSecretMap(): SecretMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SecretMap) : {};
  } catch {
    return {};
  }
}

export function loadTotpSecret(factorId: string): string | null {
  const secret = readSecretMap()[factorId];
  return typeof secret === "string" && secret ? secret : null;
}

export function saveTotpSecret(factorId: string, secret: string) {
  try {
    const map = readSecretMap();
    map[factorId] = secret;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // localStorage bisa diblokir; tetap lanjut dengan input manual.
  }
}
