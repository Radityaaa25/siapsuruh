import type { NearbyCursor } from "@siapsuruh/db/queries";
import {
  getAccount,
  getJob,
  getMyCredit,
  getProfile,
  listBlockedUserIds,
  listDisputesForJobs,
  listJobStops,
  listJobsByIds,
  listLedger,
  listMessages,
  listMyJobs,
  listMyReviewsForJobs,
  listNearbyOfflineJobs,
  listNearbyOfflineJobsPage,
  listNotifications,
  listOffers,
  listOpenOnlineJobs,
  listProfiles,
  listProofs,
  listReviewsFor,
} from "@siapsuruh/db/queries";
import type {
  AccountRow,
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
} from "@siapsuruh/db/types";
import type { JobCategory, JobMode, JobStatus } from "@siapsuruh/validators";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ChatMessage,
  DemoState,
  Job,
  JobProof,
  JobStop,
  LedgerEntry,
  Notification,
  Offer,
  Profile,
  Review,
} from "@/lib/types";

const TX_TITLE: Record<string, string> = {
  topup: "Top up saldo",
  escrow_lock: "Dana ditahan",
  escrow_refund: "Pengembalian dana",
  job_payout: "Pencairan tugas",
  platform_fee: "Biaya layanan",
  cancel_compensation: "Kompensasi batal",
  point_redeem: "Tukar poin",
  withdrawal: "Penarikan saldo",
  dispute_adjustment: "Penyesuaian sengketa",
};

const NOTIF_ICON: Record<string, string> = {
  job_claimed: "check-circle",
  job_funded: "shield-check",
  job_completed: "check-circle",
  job_submitted: "upload-file",
  offer_received: "handshake",
  offer_accepted: "handshake",
  offer_rejected: "x",
  dispute_opened: "gavel",
  dispute_resolved: "gavel",
  job_review_approved: "check-circle",
  job_review_rejected: "x",
  account_suspended: "shield",
  account_suspension_removed: "shield-check",
  identity_verified: "shield-check",
  identity_rejected: "x",
  job_started: "play",
  job_cancelled: "x",
  revision_requested: "refresh",
  withdrawal_requested: "wallet",
  points_redeemed: "sparkles",
  topup: "wallet",
  points_demo: "star-fill",
};

const NOTIF_TITLE: Record<string, string> = {
  job_claimed: "Tugasmu diambil solver",
  job_funded: "Dana escrow terkunci",
  job_completed: "Tugas selesai",
  job_submitted: "Bukti pekerjaan dikirim",
  offer_received: "Tawaran harga baru",
  offer_accepted: "Tawaranmu diterima",
  offer_rejected: "Tawaranmu ditolak",
  dispute_opened: "Sengketa dibuka",
  dispute_resolved: "Sengketa diselesaikan",
  job_review_approved: "Tugas disetujui admin",
  job_review_rejected: "Tugas ditolak admin",
  account_suspended: "Akunmu disuspensi",
  account_suspension_removed: "Suspensi akunmu dicabut",
  identity_verified: "Identitasmu terverifikasi",
  identity_rejected: "Verifikasi identitas ditolak",
  job_started: "Tugas dimulai",
  job_cancelled: "Tugas dibatalkan",
  revision_requested: "Revisi diminta",
  withdrawal_requested: "Penarikan saldo diminta",
  points_redeemed: "Poin berhasil ditukar",
  topup: "Top up saldo masuk",
  points_demo: "Poin demo ditambahkan",
};

function num(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.round(diff / 60_000));
  if (minutes < 1) return "Baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  if (hours < 48) return "Kemarin";
  return `${Math.round(hours / 24)} hari lalu`;
}

function clockTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" })
    .format(new Date(iso))
    .replace(".", ":");
}

function mapStatus(status: string): JobStatus {
  if (status === "pending_review" || status === "rejected") return "needs_review";
  if (status === "negotiating") return "open";
  return status as JobStatus;
}

function mapLevel(level: ProfileRow["level"] | undefined): Profile["level"] {
  if (level === "gold") return "Gold";
  if (level === "silver") return "Silver";
  return "Bronze";
}

function levelProgress(completed: number): NonNullable<Profile["nextLevel"]> {
  const silverAt = 5;
  const goldAt = 30;
  if (completed < silverAt) {
    return {
      label: "Silver",
      remaining: silverAt - completed,
      percent: (completed / silverAt) * 100,
    };
  }
  if (completed < goldAt) {
    return {
      label: "Gold",
      remaining: goldAt - completed,
      percent: ((completed - silverAt) / (goldAt - silverAt)) * 100,
    };
  }
  return { label: "Level tertinggi", remaining: 0, percent: 100 };
}

function mapProfile(
  row: ProfileRow | null | undefined,
  userId: string,
  account?: AccountRow | null,
): Profile {
  const name = row?.full_name ?? "Pengguna Siapsuruh";
  const rating =
    row?.avg_rating === null || row?.avg_rating === undefined ? 0 : num(row.avg_rating);
  const completed = row?.completed_jobs ?? 0;
  const reviews = row?.rating_count ?? 0;
  const cancelled = account?.cancelled_jobs ?? 0;
  const total = completed + cancelled;
  const next = levelProgress(completed);
  return {
    name,
    initials: initials(name) || userId.slice(0, 2).toUpperCase(),
    avatarUrl: row?.avatar_url ?? undefined,
    area: "",
    bio: row?.bio ?? "",
    rating: Number(rating.toFixed(1)),
    reviews,
    completed,
    level: mapLevel(row?.level),
    verified: row?.identity_status === "verified",
    phoneVerified: Boolean(row?.phone_verified_at),
    identityStatus: row?.identity_status ?? "unverified",
    skills: [],
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 100,
    pointsToNext: next.remaining > 0 ? `${next.label} · ${next.remaining} tugas lagi` : next.label,
    nextLevel: next,
  };
}

function mapReview(row: ReviewRow, reviewer: ProfileRow | undefined, jobTitle: string): Review {
  const name = reviewer?.full_name ?? "Pengguna";
  return {
    id: row.id,
    reviewerName: name,
    reviewerInitials: initials(name) || "PG",
    rating: row.rating,
    comment: row.comment ?? "",
    time: timeAgo(row.created_at),
    jobTitle,
  };
}

function mapChecklist(row: JobRow | NearbyJobRow) {
  const base = row.ai_checklist ?? [];
  const done = (("checklist_state" in row ? row.checklist_state : null) ?? []) as {
    id?: string;
    label?: string;
    done?: boolean;
  }[];
  return base.map((item, index) => {
    const id = item.id ?? `chk-${index + 1}`;
    const state = done.find((entry) => entry.id === id || entry.label === item.label);
    return { id, label: item.label, done: Boolean(state?.done ?? item.done) };
  });
}

function mapsUrlFor(stop: JobStopRow): string {
  const lat = stop.private_lat;
  const lng = stop.private_lng;
  if (stop.address_text && typeof lat === "number" && typeof lng === "number") {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    stop.area_label ?? stop.label,
  )}`;
}

function mapStops(rows: JobStopRow[]): JobStop[] {
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    label: row.label,
    area: row.area_label ?? "",
    address: row.address_text ?? undefined,
    notes: row.notes ?? undefined,
    lat: row.private_lat ?? row.public_lat ?? undefined,
    lng: row.private_lng ?? row.public_lng ?? undefined,
    mapsUrl: mapsUrlFor(row),
  }));
}

function mapJob(
  row: JobRow,
  opts: {
    userId: string;
    requesterProfile?: ProfileRow;
    solverProfile?: ProfileRow;
    distanceM?: number;
    lat?: number;
    lng?: number;
    proofs?: JobProof[];
    stops?: JobStopRow[];
    photos?: string[];
    dispute?: Job["dispute"];
    review?: Job["review"];
  },
): Job {
  const posterName = opts.requesterProfile?.full_name ?? "Requester";
  const rating =
    opts.requesterProfile?.avg_rating === null || opts.requesterProfile?.avg_rating === undefined
      ? 0
      : num(opts.requesterProfile.avg_rating);
  const status = mapStatus(row.status);
  const role =
    row.solver_id === opts.userId
      ? "solver"
      : row.requester_id === opts.userId
        ? "requester"
        : "none";
  const solverName = opts.solverProfile?.full_name ?? "Solver";
  const solverRating =
    opts.solverProfile?.avg_rating === null || opts.solverProfile?.avg_rating === undefined
      ? 0
      : num(opts.solverProfile.avg_rating);
  return {
    id: row.id,
    title: row.title,
    description: row.raw_description,
    category: row.category as JobCategory,
    mode: row.job_mode as JobMode,
    status,
    paymentMethod: row.payment_method ?? "escrow",
    commission: num(row.commission_idr),
    price: num(row.agreed_price_idr ?? row.price_idr),
    points: row.reward_points_offer,
    distanceM: Math.round(opts.distanceM ?? 0),
    lat: opts.lat,
    lng: opts.lng,
    location: row.area_label ?? (row.job_mode === "online" ? "Online" : "Bandung"),
    area: row.area_label ?? "Bandung",
    postedAt: timeAgo(row.created_at),
    duration: row.ai_meta?.estimatedMinutes ?? 60,
    skills: row.ai_meta?.skills ?? [],
    checklist: mapChecklist(row),
    requesterId: row.requester_id,
    solverId: row.solver_id ?? undefined,
    poster: {
      name: posterName,
      initials: initials(posterName) || "PM",
      rating: Number(rating.toFixed(1)),
      verified: Boolean(opts.requesterProfile?.completed_jobs),
    },
    solver: row.solver_id
      ? {
          name: solverName,
          initials: initials(solverName) || "SV",
          rating: Number(solverRating.toFixed(1)),
        }
      : undefined,
    role,
    photos: opts.photos ?? [],
    proofs: opts.proofs ?? [],
    proofPhotos: (opts.proofs ?? []).map((proof) => proof.label),
    stops: opts.stops?.length ? mapStops(opts.stops) : undefined,
    isRoute: row.is_route ?? false,
    routeDistanceM: row.route_distance_m ?? 0,
    dispute: opts.dispute,
    review: opts.review,
    submittedAt: row.submitted_at ? timeAgo(row.submitted_at) : undefined,
    completedAt: row.completed_at ? timeAgo(row.completed_at) : undefined,
  };
}

function proofLabel(fileName: string | null, storagePath: string): string {
  if (fileName?.trim()) return fileName;
  return storagePath.split("/").pop() ?? "Bukti";
}

function isExternalProof(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

function mapProofRow(proof: ProofRow): JobProof {
  const external = isExternalProof(proof.storage_path);
  return {
    id: proof.id,
    label: proofLabel(proof.file_name, proof.storage_path),
    stopId: proof.stop_id ?? undefined,
    uploaderId: proof.uploader_id,
    kind: proof.kind,
    externalUrl: external ? proof.storage_path : undefined,
    url: external ? undefined : `/api/jobs/proof-file?proofId=${encodeURIComponent(proof.id)}`,
  };
}

function notificationTone(kind: string): Notification["tone"] {
  if (kind.includes("completed")) return "success";
  if (kind.includes("dispute")) return "warning";
  if (kind.includes("review_approved")) return "success";
  if (kind.includes("review_rejected")) return "danger";
  if (kind === "account_suspended" || kind === "identity_rejected") return "danger";
  if (kind === "account_suspension_removed" || kind === "identity_verified") return "success";
  if (kind === "job_cancelled" || kind === "revision_requested") return "warning";
  if (kind === "points_redeemed" || kind === "topup" || kind === "points_demo") return "success";
  return "info";
}

function mapNotification(row: NotificationRow): Notification {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  const title =
    (typeof payload.title === "string" ? payload.title : NOTIF_TITLE[row.kind]) ??
    "Pembaruan tugas";
  const jobId = typeof payload.job_id === "string" ? payload.job_id : undefined;
  const amount =
    typeof payload.amount_idr === "number" || typeof payload.amount_idr === "string"
      ? num(payload.amount_idr as number | string)
      : typeof payload.payout_idr === "number" || typeof payload.payout_idr === "string"
        ? num(payload.payout_idr as number | string)
        : typeof payload.escrow_idr === "number" || typeof payload.escrow_idr === "string"
          ? num(payload.escrow_idr as number | string)
          : 0;
  const reviewNote =
    row.kind === "job_review_approved"
      ? "Disetujui admin"
      : row.kind === "job_review_rejected"
        ? "Ditolak admin"
        : null;
  const detailNote =
    row.kind === "account_suspended" || row.kind === "account_suspension_removed"
      ? typeof payload.reason === "string" && payload.reason.trim()
        ? payload.reason
        : null
      : row.kind === "identity_verified" ||
          row.kind === "identity_rejected" ||
          row.kind === "revision_requested"
        ? typeof payload.note === "string" && payload.note.trim()
          ? payload.note
          : null
        : null;
  const points =
    row.kind === "points_redeemed" &&
    (typeof payload.points === "number" || typeof payload.points === "string")
      ? num(payload.points as number | string)
      : 0;
  const note = reviewNote ?? detailNote ?? (points > 0 ? `${points} poin` : null);
  const body =
    amount > 0
      ? `${title} · ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)}`
      : note
        ? `${title} · ${note}`
        : title;
  const isOffer = row.kind.startsWith("offer");
  return {
    id: row.id,
    title,
    body,
    time: timeAgo(row.created_at),
    icon: NOTIF_ICON[row.kind] ?? "bell",
    tone: notificationTone(row.kind),
    read: row.read_at !== null,
    href: jobId ? `/tugas/${jobId}${isOffer ? "/chat" : ""}` : undefined,
  };
}

function mapLedger(row: LedgerRow): LedgerEntry {
  const amount = num(row.amount_idr);
  return {
    id: row.id,
    title: TX_TITLE[row.tx_type] ?? row.tx_type,
    detail: timeAgo(row.created_at),
    amount,
    time: timeAgo(row.created_at),
    tone: amount >= 0 ? "in" : row.tx_type === "escrow_lock" ? "escrow" : "out",
    status: amount >= 0 ? "Masuk" : "Keluar",
  };
}

function mapOffer(row: OfferRow): Offer {
  return {
    id: row.id,
    jobId: row.job_id,
    amount: num(row.offered_price_idr),
    message: row.message ?? "",
    createdAt: timeAgo(row.created_at),
    status:
      row.status === "accepted"
        ? "accepted"
        : row.status === "rejected" || row.status === "withdrawn"
          ? "declined"
          : "pending",
  };
}

function mapMessages(
  rows: MessageRow[],
  userId: string,
  signedUrls: Map<string, string>,
): Record<string, ChatMessage[]> {
  const chats: Record<string, ChatMessage[]> = {};
  for (const row of rows) {
    const list = chats[row.job_id] ?? [];
    list.push({
      id: row.id,
      from: row.sender_id === userId ? "me" : "them",
      text: row.body ?? "",
      imageUrl: row.image_path ? signedUrls.get(row.image_path) : undefined,
      time: clockTime(row.created_at),
    });
    chats[row.job_id] = list;
  }
  return chats;
}

async function signChatImages(
  client: SupabaseClient,
  messages: MessageRow[],
): Promise<Map<string, string>> {
  const paths = [...new Set(messages.map((row) => row.image_path).filter(Boolean))] as string[];
  if (paths.length === 0) return new Map();
  try {
    const { data } = await client.storage.from("chat").createSignedUrls(paths, 3600);
    const map = new Map<string, string>();
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) map.set(item.path, item.signedUrl);
    }
    return map;
  } catch {
    return new Map();
  }
}

export type FeedPage = { jobs: Job[]; cursor?: NearbyCursor; hasMore: boolean };

async function signStoragePaths(
  client: SupabaseClient,
  bucket: string,
  paths: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map();
  try {
    const { data } = await client.storage.from(bucket).createSignedUrls(unique, 3600);
    const map = new Map<string, string>();
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) map.set(item.path, item.signedUrl);
    }
    return map;
  } catch {
    return new Map();
  }
}

function postingPhotoPaths(rows: JobRow[]): string[] {
  return rows.flatMap((row) => row.ai_meta?.posting_photos ?? []);
}

function mapPhotoUrls(row: JobRow, signed: Map<string, string>): string[] {
  return (row.ai_meta?.posting_photos ?? [])
    .map((path) => signed.get(path))
    .filter((url): url is string => Boolean(url));
}

async function buildFeed(
  client: SupabaseClient,
  userId: string,
  center: { lat: number; lng: number } | undefined,
  cursor?: NearbyCursor,
): Promise<FeedPage> {
  let nearby: NearbyJobRow[] = [];
  if (center) {
    try {
      nearby = cursor
        ? await listNearbyOfflineJobsPage(client, center.lat, center.lng, cursor)
        : await listNearbyOfflineJobs(client, center.lat, center.lng);
    } catch {
      nearby = [];
    }
  }

  const nearIds = nearby.map((row) => row.id);
  const nearJobs = await listJobsByIds(client, nearIds);
  const nearMeta = new Map(nearby.map((row) => [row.id, row]));
  // Online jobs are newest-first and only hydrated on the first page.
  const onlineJobs = cursor ? [] : await listOpenOnlineJobs(client);
  const rows = [...nearJobs, ...onlineJobs];

  const profileIds = rows.flatMap((row) => [row.requester_id, row.solver_id]);
  const profiles = await listProfiles(
    client,
    profileIds.filter((id): id is string => Boolean(id)),
  );
  const profileMap = new Map(profiles.map((row) => [row.id, row]));
  const feedPhotos = await signStoragePaths(client, "proofs", postingPhotoPaths(rows));

  const jobs = rows.map((row) => {
    const meta = nearMeta.get(row.id);
    return mapJob(row, {
      userId,
      requesterProfile: profileMap.get(row.requester_id),
      solverProfile: row.solver_id ? profileMap.get(row.solver_id) : undefined,
      distanceM: num(meta?.distance_m),
      lat: meta?.lat ?? undefined,
      lng: meta?.lng ?? undefined,
      photos: mapPhotoUrls(row, feedPhotos),
    });
  });

  const last = nearby[nearby.length - 1];
  const next = last
    ? { distanceM: num(last.distance_m), createdAt: last.created_at, id: last.id }
    : undefined;
  return { jobs, cursor: next, hasMore: nearby.length >= 50 };
}

export async function loadFeedMore(
  client: SupabaseClient,
  userId: string,
  center: { lat: number; lng: number } | undefined,
  cursor: NearbyCursor,
): Promise<FeedPage> {
  return buildFeed(client, userId, center, cursor);
}

export async function loadRemoteState(
  client: SupabaseClient,
  userId: string,
  center?: { lat: number; lng: number },
): Promise<Partial<DemoState> & { feedCursor?: NearbyCursor; feedHasMore?: boolean }> {
  const [profile, account, myJobs, credit, feedPage] = await Promise.all([
    getProfile(client, userId),
    getAccount(client, userId),
    listMyJobs(client, userId),
    getMyCredit(client),
    buildFeed(client, userId, center),
  ]);

  const jobIds = myJobs.map((row) => row.id);
  const [notifications, ledger, offers] = await Promise.all([
    listNotifications(client, userId),
    listLedger(client, userId),
    listOffers(client, userId, jobIds),
  ]);
  // Include jobs the user bid on so negotiation chat loads for the bidder too.
  const chatJobIds = [...new Set([...jobIds, ...offers.map((row) => row.job_id)])];
  const [messages, proofs, stops, disputes, myJobReviews] = await Promise.all([
    listMessages(client, chatJobIds),
    listProofs(client, chatJobIds),
    listJobStops(client, chatJobIds),
    listDisputesForJobs(client, chatJobIds),
    listMyReviewsForJobs(client, userId, chatJobIds),
  ]);
  const chatImages = await signChatImages(client, messages);
  const disputeMap = new Map(disputes.map((row) => [row.job_id, row]));
  const myReviewMap = new Map(myJobReviews.map((row) => [row.job_id, row]));
  const proofMap = new Map<string, JobProof[]>();
  for (const proof of proofs) {
    const list = proofMap.get(proof.job_id) ?? [];
    list.push(mapProofRow(proof));
    proofMap.set(proof.job_id, list);
  }
  const stopMap = new Map<string, JobStopRow[]>();
  for (const stop of stops) {
    const list = stopMap.get(stop.job_id) ?? [];
    list.push(stop);
    stopMap.set(stop.job_id, list);
  }

  const profileIds = myJobs.flatMap((row) => [row.requester_id, row.solver_id]);
  const profiles = await listProfiles(
    client,
    profileIds.filter((id): id is string => Boolean(id)),
  );
  const profileMap = new Map(profiles.map((row) => [row.id, row]));

  const reviews = await listReviewsFor(client, userId);
  const [reviewJobs, reviewProfiles] = await Promise.all([
    listJobsByIds(client, [...new Set(reviews.map((row) => row.job_id))]),
    listProfiles(client, [...new Set(reviews.map((row) => row.reviewer_id))]),
  ]);
  const reviewJobMap = new Map(reviewJobs.map((row) => [row.id, row.title]));
  const reviewProfileMap = new Map(reviewProfiles.map((row) => [row.id, row]));
  const blockedUserIds = await listBlockedUserIds(client, userId);
  const myPhotos = await signStoragePaths(client, "proofs", postingPhotoPaths(myJobs));

  return {
    profile: mapProfile(profile, userId, account),
    balance: account ? num(account.wallet_balance_idr) : 0,
    escrow: account ? num(account.escrow_balance_idr) : 0,
    points: account?.reward_points ?? 0,
    creditLimit: num(credit?.credit_limit_idr),
    creditRemaining: num(credit?.credit_remaining_idr),
    creditDebt: num(credit?.credit_debt_idr),
    codDebt: num(credit?.cod_debt_idr),
    feed: feedPage.jobs,
    feedCursor: feedPage.cursor,
    feedHasMore: feedPage.hasMore,
    mine: myJobs.map((row) => {
      const dispute = disputeMap.get(row.id);
      const myReview = myReviewMap.get(row.id);
      return mapJob(row, {
        userId,
        requesterProfile: profileMap.get(row.requester_id),
        solverProfile: row.solver_id ? profileMap.get(row.solver_id) : undefined,
        proofs: proofMap.get(row.id),
        stops: stopMap.get(row.id),
        photos: mapPhotoUrls(row, myPhotos),
        dispute: dispute
          ? {
              reason: dispute.reason,
              chronology: dispute.reason,
              status: dispute.resolution ? "resolved" : "review",
            }
          : undefined,
        review: myReview
          ? { rating: myReview.rating, comment: myReview.comment ?? undefined }
          : undefined,
      });
    }),
    offers: offers.map(mapOffer),
    chats: mapMessages(messages, userId, chatImages),
    notifications: notifications.map(mapNotification),
    ledger: ledger.map(mapLedger),
    reviews: reviews.map((row) =>
      mapReview(
        row,
        reviewProfileMap.get(row.reviewer_id),
        reviewJobMap.get(row.job_id) ?? "Tugas",
      ),
    ),
    blockedUserIds,
  };
}

export async function fetchJobById(
  client: SupabaseClient,
  userId: string,
  jobId: string,
): Promise<Job | null> {
  const row = await getJob(client, jobId);
  if (!row) return null;
  const [requesterProfile, solverProfile, proofs, stops, disputes, myReviews] = await Promise.all([
    getProfile(client, row.requester_id),
    row.solver_id ? getProfile(client, row.solver_id) : Promise.resolve(null),
    listProofs(client, [jobId]),
    listJobStops(client, [jobId]),
    listDisputesForJobs(client, [jobId]),
    listMyReviewsForJobs(client, userId, [jobId]),
  ]);
  const photoUrls = await signStoragePaths(client, "proofs", postingPhotoPaths([row]));
  const dispute = disputes[0];
  const myReview = myReviews[0];
  return mapJob(row, {
    userId,
    requesterProfile: requesterProfile ?? undefined,
    solverProfile: solverProfile ?? undefined,
    proofs: proofs.map(mapProofRow),
    stops,
    photos: mapPhotoUrls(row, photoUrls),
    dispute: dispute
      ? {
          reason: dispute.reason,
          chronology: dispute.reason,
          status: dispute.resolution ? "resolved" : "review",
        }
      : undefined,
    review: myReview
      ? { rating: myReview.rating, comment: myReview.comment ?? undefined }
      : undefined,
  });
}

export type {
  AccountRow,
  JobRow,
  JobStopRow,
  LedgerRow,
  MessageRow,
  NotificationRow,
  OfferRow,
  ProofRow,
};
