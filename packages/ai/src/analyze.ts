import "server-only";

import {
  AiPreview,
  type AiPreview as AiPreviewType,
  type AnalyzeInput,
  JobCategory,
} from "@siapsuruh/validators";
import Groq from "groq-sdk";
import { STRUCTURING_SYSTEM_PROMPT } from "./prompts";
import { maskPII, prefilterSafety } from "./safety";

const DEFAULT_PRICE = { min: 30_000, max: 60_000, minutes: 60 };

const PRICE_TABLE: Record<string, { min: number; max: number; minutes: number }> = {
  "angkut-barang": { min: 50_000, max: 75_000, minutes: 30 },
  "antri-belanja": { min: 25_000, max: 40_000, minutes: 60 },
  desain: { min: 100_000, max: 250_000, minutes: 120 },
  kebersihan: { min: 40_000, max: 70_000, minutes: 90 },
  perbaikan: { min: 60_000, max: 120_000, minutes: 90 },
  kurir: { min: 20_000, max: 45_000, minutes: 45 },
  lainnya: DEFAULT_PRICE,
};

function checklistDefault() {
  return ["Konfirmasi detail pekerjaan", "Kerjakan sesuai kesepakatan", "Foto bukti penyelesaian"];
}
const CHECKLIST_DEFAULT = checklistDefault();
const DEFAULT_CHECKLIST = CHECKLIST_DEFAULT;

const CHECKLIST: Record<string, string[]> = {
  "angkut-barang": [
    "Konfirmasi barang dan titik lokasi",
    "Angkat dan pindahkan barang dengan aman",
    "Foto posisi akhir barang",
  ],
  "antri-belanja": [
    "Konfirmasi daftar belanja dan budget",
    "Antri dan beli barang sesuai daftar",
    "Foto struk dan barang yang dibeli",
  ],
  desain: [
    "Konfirmasi brief dan referensi visual",
    "Buat desain awal",
    "Kirim file final sesuai format",
  ],
  kebersihan: [
    "Konfirmasi area yang dibersihkan",
    "Bersihkan area sesuai target",
    "Foto hasil sebelum dan sesudah",
  ],
  perbaikan: [
    "Periksa sumber masalah",
    "Lakukan perbaikan ringan",
    "Foto hasil dan jelaskan temuan",
  ],
  kurir: [
    "Konfirmasi alamat dan waktu",
    "Ambil barang dari titik jemput",
    "Foto bukti serah terima",
  ],
  lainnya: DEFAULT_CHECKLIST,
};

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function guessCategory(text: string): JobCategory {
  const t = text.toLowerCase();
  if (/(angkat|angkut|pindah|kulkas|lemari|barang berat)/.test(t)) return "angkut-barang";
  if (/(antri|beli|belanja|titip)/.test(t)) return "antri-belanja";
  if (/(desain|logo|poster|foto|video|edit|canva)/.test(t)) return "desain";
  if (/(bersih|sapu|pel|cuci|rapikan)/.test(t)) return "kebersihan";
  if (/(perbaiki|rusak|instal|pasang|service|servis)/.test(t)) return "perbaikan";
  if (/(antar|kirim|kurir|jasa antar)/.test(t)) return "kurir";
  return "lainnya";
}

function titleFromText(text: string) {
  const cleaned = text
    .replace(/^(butuh|mau|cari|tolong|please|saya butuh)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentence = cleaned.split(/[.!?]/)[0] ?? cleaned;
  const title = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return title.length > 78 ? `${title.slice(0, 75)}...` : title || "Bantu aku menyelesaikan tugas";
}

export function fallbackPreview(
  input: AnalyzeInput,
  safety = prefilterSafety(input.text),
): AiPreviewType {
  const category = input.category ?? guessCategory(input.text);
  const price = PRICE_TABLE[category] ?? DEFAULT_PRICE;
  const checklist = (CHECKLIST[category] ?? DEFAULT_CHECKLIST).map((label) => ({
    id: uid("chk"),
    label,
  }));

  return AiPreview.parse({
    title: titleFromText(input.text),
    mode:
      input.mode ??
      (/online|zoom|google meet|desain|edit/i.test(input.text) ? "online" : "offline"),
    category,
    checklist,
    priceMin: price.min,
    priceMax: price.max,
    estimatedMinutes: price.minutes,
    skills: category === "desain" ? ["Desain"] : category === "angkut-barang" ? ["Fisik"] : [],
    notes: "Perkiraan harga dapat berubah setelah detail pekerjaan dikonfirmasi.",
    safety,
    source: "fallback",
  });
}

type GroqDraft = {
  title?: string;
  mode?: string;
  category?: string;
  checklist?: { id?: string; label?: string }[];
  priceMin?: number;
  priceMax?: number;
  estimatedMinutes?: number;
  skills?: string[];
  notes?: string;
};

async function groqPreview(input: AnalyzeInput, safety: ReturnType<typeof prefilterSafety>) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  const groq = new Groq({ apiKey });
  const masked = maskPII(input.text);
  const preferred = input.category
    ? `<preferred_category>${input.category}</preferred_category>`
    : "";
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL ?? "openai/gpt-oss-20b",
    temperature: 0.2,
    max_tokens: 900,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: STRUCTURING_SYSTEM_PROMPT },
      { role: "user", content: `${preferred}<user_task>${masked}</user_task>` },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) return null;

  const draft = JSON.parse(content) as GroqDraft;
  const min = Math.max(1_000, Math.round((draft.priceMin ?? 30_000) / 1_000) * 1_000);
  const max = Math.max(min, Math.round((draft.priceMax ?? 60_000) / 1_000) * 1_000);
  const checklist = (draft.checklist ?? [])
    .filter((item): item is { id?: string; label: string } => Boolean(item?.label))
    .slice(0, 4)
    .map((item) => ({ id: item.id || uid("chk"), label: String(item.label).slice(0, 140) }));

  if (checklist.length < 2) return null;

  return AiPreview.parse({
    title: String(draft.title ?? titleFromText(input.text)).slice(0, 80),
    mode: draft.mode === "online" ? "online" : "offline",
    category:
      input.category ??
      (JobCategory.safeParse(draft.category).success
        ? JobCategory.parse(draft.category)
        : guessCategory(input.text)),
    checklist,
    priceMin: min,
    priceMax: max,
    estimatedMinutes: Math.min(1440, Math.max(10, draft.estimatedMinutes ?? 60)),
    skills: Array.isArray(draft.skills) ? draft.skills.slice(0, 5) : [],
    notes: draft.notes?.slice(0, 400),
    safety,
    source: "groq",
  });
}

export async function analyzeTask(input: AnalyzeInput): Promise<AiPreviewType> {
  const safety = prefilterSafety(input.text);
  if (!safety.ok) return fallbackPreview(input, safety);

  try {
    const result = await groqPreview(input, safety);
    if (result) return result;
  } catch (error) {
    console.error("[ai] Groq gagal, memakai fallback:", error);
  }

  return fallbackPreview(input, safety);
}
