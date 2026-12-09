const BLOCKED = [
  "joki",
  "jokian",
  "ujian",
  "UTS",
  "UAS",
  "skripsi",
  "tesis",
  "hack",
  "retas",
  "sadap",
  "narkoba",
  "sabu",
  "ganja",
  "senjata",
  "pistol",
  "bom",
  "racun",
  "bunuh",
  "porno",
  "telanjang",
  "doxing",
  "nik",
  "kartu kredit",
  "pin atm",
  "phishing",
  "penipuan",
  "transfer gelap",
];

const SOFT_BLOCKED = ["jasa akademik", "tugas sekolah", "tugas kuliah", "paket data orang"];

export type SafetyResult = {
  ok: boolean;
  reason?: string;
  categories: string[];
};

export function prefilterSafety(text: string): SafetyResult {
  const normalized = text.toLowerCase();
  const hits = BLOCKED.filter((term) => normalized.includes(term.toLowerCase()));
  const soft = SOFT_BLOCKED.filter((term) => normalized.includes(term.toLowerCase()));

  if (soft.length > 0) {
    return {
      ok: false,
      reason:
        "Permintaan ini terindikasi jasa akademik. Siapsuruh hanya untuk bantuan pekerjaan yang sah dan tidak melanggar aturan kampus atau sekolah.",
      categories: ["akademik"],
    };
  }

  if (hits.length > 0) {
    return {
      ok: false,
      reason:
        "Permintaan ini mengandung hal yang tidak diizinkan. Ubah menjadi pekerjaan yang aman dan sah, lalu coba lagi.",
      categories: hits.slice(0, 3),
    };
  }

  return { ok: true, categories: [] };
}

export function maskPII(text: string) {
  return text
    .replace(/\b(\+62|62|0)8\d{7,11}\b/g, "[nomor disembunyikan]")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, "[email disembunyikan]")
    .replace(/\b\d{16}\b/g, "[nomor kartu disembunyikan]");
}
