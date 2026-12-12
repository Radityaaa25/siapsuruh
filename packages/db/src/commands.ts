import type { SupabaseClient } from "@supabase/supabase-js";

async function rpc<T = unknown>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export function claimJob(client: SupabaseClient, jobId: string) {
  return rpc(client, "claim_job", { p_job_id: jobId });
}

export function submitOffer(
  client: SupabaseClient,
  jobId: string,
  amount: number,
  message: string,
) {
  return rpc(client, "submit_offer", {
    p_job_id: jobId,
    p_amount_idr: amount,
    p_message: message || null,
  });
}

export function respondOffer(client: SupabaseClient, offerId: string, accept: boolean) {
  return rpc(client, "respond_offer", { p_offer_id: offerId, p_accept: accept });
}

export function startJob(
  client: SupabaseClient,
  jobId: string,
  lat: number,
  lng: number,
  accuracy: number,
) {
  return rpc(client, "start_job", {
    p_job_id: jobId,
    p_lat: lat,
    p_lng: lng,
    p_accuracy_m: accuracy,
  });
}

export function submitJob(client: SupabaseClient, jobId: string, checklist: unknown) {
  return rpc(client, "submit_job", { p_job_id: jobId, p_checklist: checklist });
}

export function requestRevision(client: SupabaseClient, jobId: string, note: string) {
  return rpc(client, "request_revision", { p_job_id: jobId, p_note: note });
}

export function openDispute(client: SupabaseClient, jobId: string, reason: string) {
  return rpc(client, "open_dispute", { p_job_id: jobId, p_reason: reason });
}

export function confirmJob(client: SupabaseClient, jobId: string) {
  return rpc(client, "confirm_job", { p_job_id: jobId });
}

export function cancelJob(client: SupabaseClient, jobId: string, reason: string) {
  return rpc(client, "cancel_job", { p_job_id: jobId, p_reason: reason });
}

export function redeemPoints(client: SupabaseClient, points: number, idemKey?: string) {
  return rpc(client, "redeem_points", {
    p_points: points,
    p_idem_key: idemKey ?? crypto.randomUUID(),
  });
}

export function requestWithdrawal(client: SupabaseClient, amount: number, idemKey?: string) {
  return rpc(client, "request_withdrawal", {
    p_amount_idr: amount,
    p_idem_key: idemKey ?? crypto.randomUUID(),
  });
}

export async function addJobProof(
  client: SupabaseClient,
  jobId: string,
  uploaderId: string,
  storagePath: string,
) {
  const { error } = await client.from("job_proofs").insert({
    job_id: jobId,
    uploader_id: uploaderId,
    kind: "photo",
    storage_path: storagePath,
  });
  if (error) throw new Error(error.message);
}

export async function blockUser(client: SupabaseClient, blockerId: string, blockedId: string) {
  const { error } = await client
    .from("user_blocks")
    .upsert(
      { blocker_id: blockerId, blocked_id: blockedId },
      { onConflict: "blocker_id,blocked_id" },
    );
  if (error) throw new Error(error.message);
}

export async function unblockUser(client: SupabaseClient, blockerId: string, blockedId: string) {
  const { error } = await client
    .from("user_blocks")
    .delete()
    .eq("blocker_id", blockerId)
    .eq("blocked_id", blockedId);
  if (error) throw new Error(error.message);
}

export async function reportJob(
  client: SupabaseClient,
  input: { jobId: string; reporterId: string; reason: string; note?: string },
) {
  const { error } = await client.from("job_reports").insert({
    job_id: input.jobId,
    reporter_id: input.reporterId,
    reason: input.reason,
    note: input.note ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function updateProfile(
  client: SupabaseClient,
  userId: string,
  patch: { fullName?: string; bio?: string; avatarUrl?: string },
) {
  const update: Record<string, string> = {};
  if (patch.fullName !== undefined) update.full_name = patch.fullName;
  if (patch.bio !== undefined) update.bio = patch.bio;
  if (patch.avatarUrl !== undefined) update.avatar_url = patch.avatarUrl;
  if (Object.keys(update).length === 0) return;
  const { error } = await client.from("user_profiles").update(update).eq("id", userId);
  if (error) throw new Error(error.message);
}

export async function sendJobMessage(
  client: SupabaseClient,
  jobId: string,
  senderId: string,
  body: string,
  imagePath?: string,
) {
  const { error } = await client.from("job_messages").insert({
    job_id: jobId,
    sender_id: senderId,
    body: body.trim() ? body.trim() : null,
    image_path: imagePath ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function getJobParties(client: SupabaseClient, jobId: string) {
  const { data, error } = await client
    .from("micro_jobs")
    .select("requester_id,solver_id")
    .eq("id", jobId)
    .maybeSingle<{ requester_id: string; solver_id: string | null }>();
  if (error) throw new Error(error.message);
  return data;
}

export async function submitReview(
  client: SupabaseClient,
  input: {
    jobId: string;
    reviewerId: string;
    revieweeId: string;
    rating: number;
    comment?: string;
  },
) {
  const { error } = await client.from("job_reviews").insert({
    job_id: input.jobId,
    reviewer_id: input.reviewerId,
    reviewee_id: input.revieweeId,
    rating: input.rating,
    comment: input.comment ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function markNotificationRead(client: SupabaseClient, userId: string, id: string) {
  const { error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function markAllNotificationsRead(client: SupabaseClient, userId: string) {
  const { error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(error.message);
}
