import { z } from "zod";

export const JOB_CATEGORIES = [
  "angkut-barang",
  "antri-belanja",
  "desain",
  "kebersihan",
  "perbaikan",
  "kurir",
  "lainnya",
] as const;

export const JobCategory = z.enum(JOB_CATEGORIES);
export type JobCategory = z.infer<typeof JobCategory>;

export const JobMode = z.enum(["offline", "online"]);
export type JobMode = z.infer<typeof JobMode>;

export const JobStatus = z.enum([
  "draft",
  "needs_review",
  "open",
  "claimed",
  "awaiting_payment",
  "funded",
  "in_progress",
  "submitted",
  "completed",
  "cancelled",
  "expired",
  "disputed",
]);
export type JobStatus = z.infer<typeof JobStatus>;

export const CheckListItem = z.object({
  id: z.string().min(1),
  label: z.string().min(3).max(140),
});
export type CheckListItem = z.infer<typeof CheckListItem>;

export const AnalyzeInput = z.object({
  text: z.string().trim().min(12, "Ceritakan minimal satu kalimat.").max(2000),
  mode: JobMode.optional(),
  category: JobCategory.optional(),
  location: z
    .object({
      label: z.string().max(160).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
    })
    .optional(),
});
export type AnalyzeInput = z.infer<typeof AnalyzeInput>;

export const SafetyFlag = z.object({
  ok: z.boolean(),
  reason: z.string().max(240).optional(),
  categories: z.array(z.string()).default([]),
});
export type SafetyFlag = z.infer<typeof SafetyFlag>;

export const AiPreview = z.object({
  title: z.string().min(4).max(80),
  mode: JobMode,
  category: JobCategory,
  checklist: z.array(CheckListItem).min(2).max(4),
  priceMin: z.number().int().positive().multipleOf(1000),
  priceMax: z.number().int().positive().multipleOf(1000),
  estimatedMinutes: z.number().int().min(10).max(1440),
  skills: z.array(z.string()).default([]),
  notes: z.string().max(400).optional(),
  safety: SafetyFlag,
  source: z.enum(["groq", "fallback"]).default("fallback"),
});
export type AiPreview = z.infer<typeof AiPreview>;

export const PublishJob = z.object({
  title: z.string().min(4).max(80),
  description: z.string().min(12).max(2000),
  mode: JobMode,
  category: JobCategory,
  checklist: z.array(CheckListItem).min(2).max(6),
  priceMin: z.number().int().positive().multipleOf(1000),
  priceMax: z.number().int().positive().multipleOf(1000),
  estimatedMinutes: z.number().int().min(10).max(1440),
  locationLabel: z.string().max(160).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  paymentMethod: z.enum(["escrow", "cod"]).default("escrow"),
  aiPreview: AiPreview.optional(),
});
export type PublishJob = z.infer<typeof PublishJob>;

export const OfferInput = z.object({
  jobId: z.string().min(1),
  amount: z.number().int().positive(),
  message: z.string().max(280).optional(),
});
export type OfferInput = z.infer<typeof OfferInput>;

export const CheckInInput = z.object({
  jobId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().max(100),
});
export type CheckInInput = z.infer<typeof CheckInInput>;

export const ProofInput = z.object({
  jobId: z.string().min(1),
  checklist: z.array(z.string()).min(1),
  photoPaths: z.array(z.string()).min(1),
  note: z.string().max(500).optional(),
});
export type ProofInput = z.infer<typeof ProofInput>;

export const ReviewInput = z.object({
  jobId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(600).optional(),
});
export type ReviewInput = z.infer<typeof ReviewInput>;

export const DisputeInput = z.object({
  jobId: z.string().min(1),
  reason: z.enum([
    "hasil-tidak-sesuai",
    "pengerja-tidak-datang",
    "peminta-tidak-merespons",
    "lainnya",
  ]),
  chronology: z.string().min(20).max(2000),
});
export type DisputeInput = z.infer<typeof DisputeInput>;

export const TopupInput = z.object({
  amount: z.number().int().min(10000).max(10_000_000),
});
export type TopupInput = z.infer<typeof TopupInput>;

export const RedeemPointsInput = z.object({
  points: z.number().int().min(500).multipleOf(100),
});
export type RedeemPointsInput = z.infer<typeof RedeemPointsInput>;

export const POINTS_TO_RUPIAH = 10;
export const MIN_REDEEM_POINTS = 500;
export const PLATFORM_FEE_PERCENT = 0;

export function clampPrice(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
