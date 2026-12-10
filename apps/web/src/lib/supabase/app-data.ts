import {
  getAccount,
  getProfile,
  listJobsByIds,
  listLedger,
  listMessages,
  listMyJobs,
  listNearbyOfflineJobs,
  listNotifications,
  listOffers,
  listOpenOnlineJobs,
  listProfiles,
} from "@siapsuruh/db/queries";
import type {
  AccountRow,
  JobRow,
  LedgerRow,
  MessageRow,
  NearbyJobRow,
  NotificationRow,
  OfferRow,
  ProfileRow,
} from "@siapsuruh/db/types";
import type { JobCategory, JobMode, JobStatus } from "@siapsuruh/validators";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ChatMessage,
  DemoState,
  Job,
  LedgerEntry,
  Notification,
  Offer,
  Profile,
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

function mapProfile(row: ProfileRow | null | undefined, userId: string): Profile {
  const name = row?.full_name ?? "Pengguna Siapsuruh";
  const rating =
    row?.avg_rating === null || row?.avg_rating === undefined ? 0 : num(row.avg_rating);
  return {
    name,
    initials: initials(name) || userId.slice(0, 2).toUpperCase(),
    area: "Bandung",
    bio: row?.bio ?? "",
    rating: Number(rating.toFixed(1)),
    reviews: row?.rating_count ?? 0,
    completed: row?.completed_jobs ?? 0,
    level: mapLevel(row?.level),
    verified: false,
    skills: [],
    completionRate: 100,
    pointsToNext: "Terus selesaikan tugas",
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

function mapJob(
  row: JobRow,
  opts: { userId: string; profile?: ProfileRow; distanceM?: number; lat?: number; lng?: number },
): Job {
  const posterName = opts.profile?.full_name ?? "Requester";
  const rating =
    opts.profile?.avg_rating === null || opts.profile?.avg_rating === undefined
      ? 0
      : num(opts.profile.avg_rating);
  const status = mapStatus(row.status);
  const role = row.solver_id === opts.userId ? "solver" : "requester";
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
    poster: {
      name: posterName,
      initials: initials(posterName) || "PM",
      rating: Number(rating.toFixed(1)),
      verified: Boolean(opts.profile?.completed_jobs),
    },
    role,
    submittedAt: row.submitted_at ? timeAgo(row.submitted_at) : undefined,
    completedAt: row.completed_at ? timeAgo(row.completed_at) : undefined,
  };
}

function mapNotification(row: NotificationRow): Notification {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  const title = typeof payload.title === "string" ? payload.title : "Pembaruan tugas";
  const jobId = typeof payload.job_id === "string" ? payload.job_id : undefined;
  const amount =
    typeof payload.payout_idr === "number" || typeof payload.payout_idr === "string"
      ? num(payload.payout_idr as number | string)
      : typeof payload.escrow_idr === "number" || typeof payload.escrow_idr === "string"
        ? num(payload.escrow_idr as number | string)
        : 0;
  const body =
    amount > 0
      ? `${title} · ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)}`
      : title;
  return {
    id: row.id,
    title,
    body,
    time: timeAgo(row.created_at),
    icon: NOTIF_ICON[row.kind] ?? "bell",
    tone: row.kind.includes("completed")
      ? "success"
      : row.kind.includes("dispute")
        ? "warning"
        : "info",
    read: row.read_at !== null,
    href: jobId ? `/tugas/${jobId}` : undefined,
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

function mapMessages(rows: MessageRow[], userId: string): Record<string, ChatMessage[]> {
  const chats: Record<string, ChatMessage[]> = {};
  for (const row of rows) {
    const list = chats[row.job_id] ?? [];
    list.push({
      id: row.id,
      from: row.sender_id === userId ? "me" : "them",
      text: row.body ?? "",
      time: clockTime(row.created_at),
    });
    chats[row.job_id] = list;
  }
  return chats;
}

export async function loadRemoteState(
  client: SupabaseClient,
  userId: string,
  center?: { lat: number; lng: number },
): Promise<Partial<DemoState>> {
  const [profile, account, myJobs, onlineJobs] = await Promise.all([
    getProfile(client, userId),
    getAccount(client, userId),
    listMyJobs(client, userId),
    listOpenOnlineJobs(client),
  ]);

  let nearby: NearbyJobRow[] = [];
  try {
    if (center) {
      nearby = await listNearbyOfflineJobs(client, center.lat, center.lng);
    }
  } catch {
    nearby = [];
  }

  const nearIds = nearby.map((row) => row.id);
  const nearJobs = await listJobsByIds(client, nearIds);
  const nearMeta = new Map(nearby.map((row) => [row.id, row]));
  const feedRows = [...nearJobs, ...onlineJobs];

  const profileIds = [...feedRows, ...myJobs].flatMap((row) => [row.requester_id, row.solver_id]);
  const profiles = await listProfiles(
    client,
    profileIds.filter((id): id is string => Boolean(id)),
  );
  const profileMap = new Map(profiles.map((row) => [row.id, row]));

  const jobIds = myJobs.map((row) => row.id);
  const [notifications, ledger, offers, messages] = await Promise.all([
    listNotifications(client, userId),
    listLedger(client, userId),
    listOffers(client, userId, jobIds),
    listMessages(client, jobIds),
  ]);

  const feed = feedRows.map((row) => {
    const meta = nearMeta.get(row.id);
    return mapJob(row, {
      userId,
      profile: profileMap.get(row.requester_id),
      distanceM: num(meta?.distance_m),
      lat: meta?.lat ?? undefined,
      lng: meta?.lng ?? undefined,
    });
  });

  return {
    profile: mapProfile(profile, userId),
    balance: account ? num(account.wallet_balance_idr) : 0,
    escrow: account ? num(account.escrow_balance_idr) : 0,
    points: account?.reward_points ?? 0,
    feed,
    mine: myJobs.map((row) => {
      const meta = nearMeta.get(row.id);
      return mapJob(row, {
        userId,
        profile: profileMap.get(row.solver_id ?? row.requester_id),
        lat: meta?.lat ?? undefined,
        lng: meta?.lng ?? undefined,
        distanceM: num(meta?.distance_m),
      });
    }),
    offers: offers.map(mapOffer),
    chats: mapMessages(messages, userId),
    notifications: notifications.map(mapNotification),
    ledger: ledger.map(mapLedger),
  };
}

export type { AccountRow, JobRow, LedgerRow, MessageRow, NotificationRow, OfferRow };
