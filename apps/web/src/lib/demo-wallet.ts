export const DEMO_TOPUP_METHODS = [
  {
    id: "qris",
    label: "QRIS",
    hint: "Scan pakai m-banking atau e-wallet",
    icon: "qris",
  },
  {
    id: "bank_transfer",
    label: "Transfer Bank",
    hint: "BCA, BNI, Mandiri, atau BRI",
    icon: "bank",
  },
  {
    id: "virtual_account",
    label: "Virtual Account",
    hint: "Nomor VA khusus untuk pembayaran ini",
    icon: "receipt",
  },
  {
    id: "ewallet",
    label: "E-Wallet",
    hint: "GoPay, OVO, DANA, atau ShopeePay",
    icon: "ewallet",
  },
] as const;

export type DemoTopupMethod = (typeof DEMO_TOPUP_METHODS)[number]["id"];

export const DEMO_TOPUP_CHANNELS: Record<DemoTopupMethod, readonly string[]> = {
  qris: ["QRIS"],
  bank_transfer: ["BCA", "BNI", "Mandiri", "BRI"],
  virtual_account: ["BCA", "BNI", "Mandiri", "BRI"],
  ewallet: ["GoPay", "OVO", "DANA", "ShopeePay"],
};

export const DEMO_TOPUP_MIN_IDR = 10_000;
export const DEMO_TOPUP_MAX_IDR = 5_000_000;

export function isDemoTopupMethod(value: unknown): value is DemoTopupMethod {
  return DEMO_TOPUP_METHODS.some((method) => method.id === value);
}

export function demoTopupMethodLabel(method: DemoTopupMethod) {
  return DEMO_TOPUP_METHODS.find((item) => item.id === method)?.label ?? "Top up";
}
