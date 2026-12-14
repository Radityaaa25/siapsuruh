import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AccountRow,
  DisputeRow,
  JobReviewRow,
  JobRow,
  JobStopRow,
  LedgerRow,
  MessageRow,
  NearbyJobRow,
  NotificationRow,
  OfferRow,
  ProfileRow,
  ProofRow,
  ReviewRow,
} from "./types";

function unwrap<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const JOB_COLUMNS =
  "id,requester_id,solver_id,title,raw_description,job_mode,category,area_label,price_idr,agreed_price_idr,reward_points_offer,ai_checklist,checklist_state,ai_meta,payment_method,commission_idr,status,is_route,route_distance_m,created_at,submitted_at,completed_at";

export async function getCurrentUserId(client: SupabaseClient): Promise<string | null> {
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}

export async function getProfile(client: SupabaseClient, userId: string) {
  return unwrap(
    await client
      .from("user_profiles")
      .select(
        "id,full_name,avatar_url,bio,avg_rating,rating_count,completed_jobs,level,phone_verified_at,identity_status",
      )
      .eq("id", userId)
      .maybeSingle<ProfileRow>(),
  );
}

export async function getAccount(client: SupabaseClient, userId: string) {
  return unwrap(
    await client
      .from("user_accounts")
      .select(
        "user_id,wallet_balance_idr,escrow_balance_idr,reward_points,cod_debt_idr,cancelled_jobs",
      )
      .eq("user_id", userId)
      .maybeSingle<AccountRow>(),
  );
}

export async function listOpenOnlineJobs(client: SupabaseClient) {
  return (
    unwrap(
      await client
        .from("micro_jobs")
        .select(JOB_COLUMNS)
        .in("status", ["open", "negotiating"])
        .eq("job_mode", "online")
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<JobRow[]>(),
    ) ?? []
  );
}

export async function listNearbyOfflineJobs(client: SupabaseClient, lat: number, lng: number) {
  return unwrap(
    await client.rpc("nearby_jobs", {
      p_lat: lat,
      p_lng: lng,
      p_radius_m: 5000,
      p_limit: 50,
    }),
  ) as NearbyJobRow[];
}

export type NearbyCursor = { distanceM: number; createdAt: string; id: string };

export async function listNearbyOfflineJobsPage(
  client: SupabaseClient,
  lat: number,
  lng: number,
  cursor: NearbyCursor,
) {
  return unwrap(
    await client.rpc("nearby_jobs", {
      p_lat: lat,
      p_lng: lng,
      p_radius_m: 5000,
      p_cursor_distance_m: cursor.distanceM,
      p_cursor_created_at: cursor.createdAt,
      p_cursor_id: cursor.id,
      p_limit: 50,
    }),
  ) as NearbyJobRow[];
}

export async function listMyJobs(client: SupabaseClient, userId: string) {
  return (
    unwrap(
      await client
        .from("micro_jobs")
        .select(JOB_COLUMNS)
        .or(`requester_id.eq.${userId},solver_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(100)
        .returns<JobRow[]>(),
    ) ?? []
  );
}

export async function listJobsByIds(client: SupabaseClient, ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return [] as JobRow[];
  return (
    unwrap(
      await client.from("micro_jobs").select(JOB_COLUMNS).in("id", unique).returns<JobRow[]>(),
    ) ?? []
  );
}

export async function getJob(client: SupabaseClient, jobId: string) {
  return unwrap(
    await client.from("micro_jobs").select(JOB_COLUMNS).eq("id", jobId).maybeSingle<JobRow>(),
  );
}

export async function listProfiles(client: SupabaseClient, ids: string[]) {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return [] as ProfileRow[];
  return (
    unwrap(
      await client
        .from("user_profiles")
        .select(
          "id,full_name,avatar_url,bio,avg_rating,rating_count,completed_jobs,level,phone_verified_at,identity_status",
        )
        .in("id", unique)
        .returns<ProfileRow[]>(),
    ) ?? []
  );
}

export async function listNotifications(client: SupabaseClient, userId: string) {
  return (
    unwrap(
      await client
        .from("notifications")
        .select("id,kind,payload,read_at,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<NotificationRow[]>(),
    ) ?? []
  );
}

export async function listLedger(client: SupabaseClient, userId: string) {
  return (
    unwrap(
      await client
        .from("wallet_transactions")
        .select("id,tx_type,amount_idr,escrow_delta_idr,points_delta,created_at,job_id")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<LedgerRow[]>(),
    ) ?? []
  );
}

export async function listOffers(client: SupabaseClient, userId: string, jobIds: string[]) {
  const scope =
    jobIds.length > 0
      ? `solver_id.eq.${userId},job_id.in.(${jobIds.join(",")})`
      : `solver_id.eq.${userId}`;
  return (
    unwrap(
      await client
        .from("job_offers")
        .select("id,job_id,solver_id,offered_price_idr,message,status,created_at")
        .or(scope)
        .order("created_at", { ascending: false })
        .limit(100)
        .returns<OfferRow[]>(),
    ) ?? []
  );
}

export async function listMessages(client: SupabaseClient, jobIds: string[]) {
  if (jobIds.length === 0) return [] as MessageRow[];
  return (
    unwrap(
      await client
        .from("job_messages")
        .select("id,job_id,sender_id,body,image_path,created_at")
        .in("job_id", jobIds)
        .order("created_at", { ascending: true })
        .limit(500)
        .returns<MessageRow[]>(),
    ) ?? []
  );
}

export async function listProofs(client: SupabaseClient, jobIds: string[]) {
  if (jobIds.length === 0) return [] as ProofRow[];
  return (
    unwrap(
      await client
        .from("job_proofs")
        .select("id,job_id,uploader_id,kind,storage_path,file_name,stop_id")
        .in("job_id", jobIds)
        .order("created_at", { ascending: true })
        .limit(200)
        .returns<ProofRow[]>(),
    ) ?? []
  );
}

export async function listJobStops(client: SupabaseClient, jobIds: string[]) {
  if (jobIds.length === 0) return [] as JobStopRow[];
  return unwrap(
    await client.rpc("job_stops_for", { p_job_ids: [...new Set(jobIds)] }),
  ) as JobStopRow[];
}

export async function listBlockedUserIds(client: SupabaseClient, userId: string) {
  const rows =
    unwrap(
      await client
        .from("user_blocks")
        .select("blocked_id")
        .eq("blocker_id", userId)
        .returns<{ blocked_id: string }[]>(),
    ) ?? [];
  return rows.map((row) => row.blocked_id);
}

export async function listDisputesForJobs(client: SupabaseClient, jobIds: string[]) {
  if (jobIds.length === 0) return [] as DisputeRow[];
  return (
    unwrap(
      await client
        .from("disputes")
        .select("job_id,reason,resolution")
        .in("job_id", jobIds)
        .returns<DisputeRow[]>(),
    ) ?? []
  );
}

export async function listMyReviewsForJobs(
  client: SupabaseClient,
  reviewerId: string,
  jobIds: string[],
) {
  if (jobIds.length === 0) return [] as JobReviewRow[];
  return (
    unwrap(
      await client
        .from("job_reviews")
        .select("job_id,rating,comment")
        .eq("reviewer_id", reviewerId)
        .in("job_id", jobIds)
        .returns<JobReviewRow[]>(),
    ) ?? []
  );
}

export async function listReviewsFor(client: SupabaseClient, userId: string) {
  return (
    unwrap(
      await client
        .from("job_reviews")
        .select("id,job_id,reviewer_id,rating,comment,created_at")
        .eq("reviewee_id", userId)
        .order("created_at", { ascending: false })
        .limit(20)
        .returns<ReviewRow[]>(),
    ) ?? []
  );
}

export type CreditSummary = {
  credit_limit_idr: number;
  credit_remaining_idr: number;
  credit_debt_idr: number;
  cod_debt_idr: number;
};

export async function getMyCredit(client: SupabaseClient) {
  return unwrap(await client.rpc("my_credit").single()) as CreditSummary | null;
}
