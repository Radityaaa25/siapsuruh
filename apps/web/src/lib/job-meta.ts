export const CATEGORY_ICONS: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  perbaikan: "settings",
  kurir: "navigation",
  lainnya: "clipboard",
};

export const CATEGORY_LABELS: Record<string, string> = {
  "angkut-barang": "Angkat barang",
  "antri-belanja": "Antri & belanja",
  desain: "Desain",
  kebersihan: "Kebersihan",
  perbaikan: "Perbaikan",
  kurir: "Kurir",
  lainnya: "Lainnya",
};

export function rewardPoints(estimatedMinutes: number) {
  return Math.max(8, Math.round(estimatedMinutes / 5));
}
