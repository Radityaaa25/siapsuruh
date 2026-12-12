"use server";

import { AdminReviewJobInput } from "@siapsuruh/validators";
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
