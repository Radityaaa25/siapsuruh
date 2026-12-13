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

export const JobStop = z.object({
  kind: z.enum(["pickup", "destination", "waypoint"]),
  label: z.string().trim().min(2).max(120),
  area: z.string().max(160).optional(),
  address: z.string().trim().min(8).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  notes: z.string().max(300).optional(),
});
export type JobStop = z.infer<typeof JobStop>;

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
  stops: z.array(JobStop).min(2).max(10).optional(),
  aiPreview: AiPreview.optional(),
});
export type PublishJob = z.infer<typeof PublishJob>;

export const ROUTE_PER_KM_IDR = 2_000;

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const radius = 6_371_000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * radius * Math.asin(Math.sqrt(h)));
}

export function routeDistanceMeters(stops: { lat: number; lng: number }[]): number {
  let total = 0;
  for (let index = 1; index < stops.length; index += 1) {
    const previous = stops[index - 1];
    const current = stops[index];
    if (!previous || !current) continue;
    total += distanceMeters(previous, current);
  }
  return total;
}

export function routeSurchargeIdr(distanceM: number, perKm = ROUTE_PER_KM_IDR): number {
  if (!Number.isFinite(distanceM) || distanceM <= 0) return 0;
  return Math.ceil(distanceM / 1_000) * perKm;
}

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

export const AdminReviewJobInput = z
  .object({
    jobId: z.string().uuid(),
    approve: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((input, context) => {
    if (!input.approve && !input.reason) {
      context.addIssue({
        code: "custom",
        message: "Alasan penolakan wajib diisi.",
        path: ["reason"],
      });
    }
  });
export type AdminReviewJobInput = z.infer<typeof AdminReviewJobInput>;

export const AdminReviewCursor = z.object({
  createdAt: z.string().datetime({ offset: true }),
  id: z.string().uuid(),
});
export type AdminReviewCursor = z.infer<typeof AdminReviewCursor>;
export const AdminDisputeId = z.string().uuid();

export const AdminResolveDisputeInput = z
  .object({
    disputeId: z.string().uuid(),
    resolution: z.enum(["release", "refund", "split"]),
    solverSharePct: z.number().int().min(0).max(100).nullable(),
    confirmed: z.boolean(),
  })
  .superRefine((input, context) => {
    if (input.resolution === "split" && input.solverSharePct === null) {
      context.addIssue({
        code: "custom",
        message: "Persentase bagian pengerja wajib diisi untuk pembagian.",
        path: ["solverSharePct"],
      });
    }
    if (input.resolution !== "split" && input.solverSharePct !== null) {
      context.addIssue({
        code: "custom",
        message: "Persentase bagian hanya berlaku untuk pembagian.",
        path: ["solverSharePct"],
      });
    }
    if (!input.confirmed) {
      context.addIssue({
        code: "custom",
        message: "Konfirmasi penyelesaian sengketa wajib dilakukan.",
        path: ["confirmed"],
      });
    }
  });
export type AdminResolveDisputeInput = z.infer<typeof AdminResolveDisputeInput>;

export const AdminReportId = z.string().uuid();

export const AdminUpdateReportInput = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("report"),
    reportId: z.string().uuid(),
    status: z.enum(["open", "reviewing", "actioned", "dismissed"]),
  }),
  z.object({
    source: z.literal("job_report"),
    reportId: z.string().uuid(),
    status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
  }),
]);
export type AdminUpdateReportInput = z.infer<typeof AdminUpdateReportInput>;

export const AdminUserId = z.string().uuid();
export const AdminUserSearch = z.string().trim().max(80);

export const AdminSetSuspensionInput = z
  .object({
    userId: AdminUserId,
    decision: z.enum(["suspend", "unsuspend"]),
    suspendedUntil: z.string().datetime({ offset: true }).nullable(),
    reason: z.string().trim().min(5, "Alasan minimal 5 karakter.").max(500),
    confirmed: z.boolean(),
  })
  .superRefine((input, context) => {
    if (input.decision === "suspend" && input.suspendedUntil === null) {
      context.addIssue({
        code: "custom",
        message: "Waktu berakhir suspensi wajib diisi.",
        path: ["suspendedUntil"],
      });
    }
    if (input.decision === "unsuspend" && input.suspendedUntil !== null) {
      context.addIssue({
        code: "custom",
        message: "Pencabutan suspensi tidak boleh menyertakan waktu berakhir.",
        path: ["suspendedUntil"],
      });
    }
    if (!input.confirmed) {
      context.addIssue({
        code: "custom",
        message: "Konfirmasi tindakan akun wajib dilakukan.",
        path: ["confirmed"],
      });
    }
  });
export type AdminSetSuspensionInput = z.infer<typeof AdminSetSuspensionInput>;

export const AdminReviewIdentityInput = z
  .object({
    sessionId: z.string().uuid(),
    approve: z.boolean(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((input, context) => {
    if (!input.approve && !input.note) {
      context.addIssue({
        code: "custom",
        message: "Catatan penolakan verifikasi wajib diisi.",
        path: ["note"],
      });
    }
  });
export type AdminReviewIdentityInput = z.infer<typeof AdminReviewIdentityInput>;

export const AdminSettingKey = z.enum(["kill_claims", "kill_withdraw", "kill_ai"]);
export const AdminSetSettingInput = z
  .object({
    key: AdminSettingKey,
    value: z.boolean(),
    confirmed: z.boolean(),
  })
  .superRefine((input, context) => {
    if (!input.confirmed) {
      context.addIssue({
        code: "custom",
        message: "Konfirmasi perubahan pengaturan wajib dilakukan.",
        path: ["confirmed"],
      });
    }
  });
export type AdminSetSettingInput = z.infer<typeof AdminSetSettingInput>;

const AdminAuditDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal audit harus berformat YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Tanggal audit tidak valid.");

export const AdminAuditEntryId = z.string().uuid();
export const AdminAuditFilters = z
  .object({
    action: z.string().trim().max(100).optional(),
    adminId: z.string().uuid().optional(),
    from: AdminAuditDate.optional(),
    to: AdminAuditDate.optional(),
  })
  .superRefine((input, context) => {
    if (input.from && input.to && input.from > input.to) {
      context.addIssue({
        code: "custom",
        message: "Tanggal awal tidak boleh melewati tanggal akhir.",
        path: ["from"],
      });
    }
  });
export type AdminAuditFilters = z.infer<typeof AdminAuditFilters>;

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
