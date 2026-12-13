"use server";

import {
  AdminResolveDisputeInput,
  AdminReviewJobInput,
  AdminUpdateReportInput,
} from "@siapsuruh/validators";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/require-admin";
import { getAdminServerSupabase } from "@/lib/supabase/server";

export type AdminReviewActionState = {
  error: boolean;
  message: string | null;
};

export async function signOutAdmin() {
  const supabase = await getAdminServerSupabase();
  if (!supabase) redirect("/login?error=config");

  const { error } = await supabase.auth.signOut();
  if (error) redirect("/login?error=signout");

  redirect("/login?signedOut=1");
}

export async function reviewJobAction(
  _previousState: AdminReviewActionState,
  formData: FormData,
): Promise<AdminReviewActionState> {
  await requireAdminSession();

  const decision = formData.get("decision");
  if (decision !== "approve" && decision !== "reject") {
    return { error: true, message: "Keputusan review tidak valid." };
  }

  const reason = formData.get("reason");
  const parsed = AdminReviewJobInput.safeParse({
    jobId: formData.get("jobId"),
    approve: decision === "approve",
    reason: typeof reason === "string" ? reason : undefined,
  });

  if (!parsed.success) {
    return {
      error: true,
      message: parsed.error.issues[0]?.message ?? "Masukan review tidak valid.",
    };
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) return { error: true, message: "Konfigurasi Supabase admin belum tersedia." };

  const { data: status, error } = await supabase.rpc("admin_review_job", {
    p_job_id: parsed.data.jobId,
    p_approve: parsed.data.approve,
    p_reason: parsed.data.reason || null,
  });

  if (error) {
    if (error.message.includes("JJ402 INSUFFICIENT_FUNDS")) {
      return { error: true, message: "Saldo peminta tidak cukup untuk menyetujui tugas ini." };
    }
    if (error.message.includes("JJ404 JOB_NOT_FOUND")) {
      return { error: true, message: "Tugas tidak ditemukan atau sudah keluar dari antrean." };
    }
    if (error.message.includes("JJ409 INVALID_STATE")) {
      return { error: true, message: "Status tugas sudah berubah. Muat ulang antrean." };
    }
    if (error.message.includes("JJ400 REVIEW_REASON_REQUIRED")) {
      return { error: true, message: "Alasan penolakan wajib diisi." };
    }
    return { error: true, message: `Review gagal: ${error.message}` };
  }

  const expectedStatus = parsed.data.approve ? "open" : "rejected";
  if (status !== expectedStatus) {
    return { error: true, message: "Status tugas tidak sesuai hasil keputusan review." };
  }

  revalidatePath("/");
  redirect(`/?review=${parsed.data.approve ? "approved" : "rejected"}`);
}

export type AdminDisputeActionState = {
  error: boolean;
  message: string | null;
};

export async function resolveDisputeAction(
  _previousState: AdminDisputeActionState,
  formData: FormData,
): Promise<AdminDisputeActionState> {
  await requireAdminSession();

  const resolution = formData.get("resolution");
  const shareValue = formData.get("solverSharePct");
  const parsed = AdminResolveDisputeInput.safeParse({
    disputeId: formData.get("disputeId"),
    resolution,
    solverSharePct:
      typeof shareValue === "string" && shareValue.trim() !== "" ? Number(shareValue) : null,
    confirmed: formData.get("confirmed") === "yes",
  });

  if (!parsed.success) {
    return {
      error: true,
      message: parsed.error.issues[0]?.message ?? "Masukan penyelesaian sengketa tidak valid.",
    };
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) return { error: true, message: "Konfigurasi Supabase admin belum tersedia." };

  const { data: status, error } = await supabase.rpc("resolve_dispute", {
    p_dispute_id: parsed.data.disputeId,
    p_resolution: parsed.data.resolution,
    p_solver_share_pct: parsed.data.solverSharePct,
  });

  if (error) {
    if (error.message.includes("JJ404 DISPUTE_NOT_FOUND")) {
      return { error: true, message: "Sengketa tidak ditemukan." };
    }
    if (error.message.includes("JJ409 DISPUTE_ALREADY_RESOLVED")) {
      return { error: true, message: "Sengketa sudah diselesaikan. Muat ulang antrean." };
    }
    if (error.message.includes("JJ409 ESCROW_MISMATCH")) {
      return {
        error: true,
        message:
          "Saldo escrow tidak sesuai. Keputusan tidak diterapkan; periksa transaksi terkait.",
      };
    }
    if (error.message.includes("JJ400 INVALID_SPLIT")) {
      return { error: true, message: "Persentase pembagian harus antara 0 dan 100." };
    }
    return { error: true, message: `Penyelesaian sengketa gagal: ${error.message}` };
  }

  const expectedStatus = parsed.data.resolution === "refund" ? "cancelled" : "completed";
  if (status !== expectedStatus) {
    return { error: true, message: "Status tugas tidak sesuai hasil penyelesaian sengketa." };
  }

  revalidatePath("/disputes");
  redirect(`/disputes?resolved=${parsed.data.resolution}`);
}

export type AdminReportActionState = {
  error: boolean;
  message: string | null;
};

export async function updateReportAction(
  _previousState: AdminReportActionState,
  formData: FormData,
): Promise<AdminReportActionState> {
  await requireAdminSession();

  const parsed = AdminUpdateReportInput.safeParse({
    source: formData.get("source"),
    reportId: formData.get("reportId"),
    status: formData.get("status"),
  });
  if (!parsed.success) {
    return {
      error: true,
      message: parsed.error.issues[0]?.message ?? "Masukan status laporan tidak valid.",
    };
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) return { error: true, message: "Konfigurasi Supabase admin belum tersedia." };

  const rpcName =
    parsed.data.source === "report" ? "admin_update_report" : "admin_update_job_report";
  const { data: status, error } = await supabase.rpc(rpcName, {
    p_report_id: parsed.data.reportId,
    p_status: parsed.data.status,
  });

  if (error) {
    if (
      error.message.includes("JJ404 REPORT_NOT_FOUND") ||
      error.message.includes("JJ404 JOB_REPORT_NOT_FOUND")
    ) {
      return { error: true, message: "Laporan tidak ditemukan." };
    }
    if (error.message.includes("JJ400 INVALID_REPORT_STATUS")) {
      return { error: true, message: "Status laporan tidak valid." };
    }
    return { error: true, message: `Pembaruan laporan gagal: ${error.message}` };
  }

  if (status !== parsed.data.status) {
    return { error: true, message: "Status laporan tidak sesuai hasil pembaruan." };
  }

  revalidatePath("/reports");
  redirect(`/reports?updated=${parsed.data.source}-${parsed.data.status}`);
}
