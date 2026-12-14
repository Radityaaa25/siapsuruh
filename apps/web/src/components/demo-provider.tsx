"use client";

import {
  blockUser as blockUserRpc,
  cancelJob as cancelJobRpc,
  claimJob as claimJobRpc,
  confirmJob as confirmJobRpc,
  getJobParties,
  markAllNotificationsRead,
  markNotificationRead,
  openDispute as openDisputeRpc,
  redeemPoints,
  reportJob as reportJobRpc,
  requestRevision as requestRevisionRpc,
  requestWithdrawal as requestWithdrawalRpc,
  respondOffer as respondOfferRpc,
  sendJobMessage,
  startJob as startJobRpc,
  submitJob as submitJobRpc,
  submitOffer as submitOfferRpc,
  submitReview as submitReviewRpc,
  unblockUser as unblockUserRpc,
  updateProfile as updateProfileRpc,
} from "@siapsuruh/db/commands";
import type { NearbyCursor } from "@siapsuruh/db/queries";
import { Icon } from "@siapsuruh/ui";
import type { AiPreview, JobCategory, JobMode, JobStatus, JobStop } from "@siapsuruh/validators";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { findJob, getChat, seedState } from "@/lib/demo-data";
import {
  DEMO_TOPUP_MAX_IDR,
  DEMO_TOPUP_MIN_IDR,
  type DemoTopupMethod,
  demoTopupMethodLabel,
} from "@/lib/demo-wallet";
import { normalizeImageFile } from "@/lib/image-file";
import { rewardPoints } from "@/lib/job-meta";
import { fetchJobById, loadFeedMore, loadRemoteState } from "@/lib/supabase/app-data";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type {
  ChatMessage,
  DemoState,
  Job,
  JobStop as JobStopView,
  LedgerEntry,
  Notification,
} from "@/lib/types";
import { ACTIVE_LOCATION_KEY, LOCATION_CHANGED_EVENT } from "@/lib/use-user-location";

const STORAGE_KEY = "jj_demo_v3";

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowTime() {
  return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" })
    .format(new Date())
    .replace(".", ":");
}

function activeCenter() {
  try {
    const raw = window.localStorage.getItem(ACTIVE_LOCATION_KEY);
    const parsed = raw ? (JSON.parse(raw) as { lat?: number; lng?: number }) : null;
    if (typeof parsed?.lat === "number" && typeof parsed?.lng === "number") {
      return { lat: parsed.lat, lng: parsed.lng };
    }
  } catch {
    // localStorage bisa diblokir; pakai pusat default.
  }
  return undefined;
}

type PublishLocation = { label: string; lat: number; lng: number };
type PaymentMethod = "escrow" | "cod";

export type DemoTopupInput = {
  amount: number;
  method?: DemoTopupMethod;
  channel?: string;
  idempotencyKey?: string;
};

type DemoContextValue = {
  state: DemoState;
  hydrated: boolean;
  userId: string;
  unread: number;
  feedHasMore: boolean;
  refresh: () => void;
  loadMoreFeed: () => Promise<void>;
  analyze: (
    text: string,
    category?: JobCategory,
    captchaToken?: string,
  ) => Promise<AiPreview | null>;
  setDraftText: (text: string) => void;
  setDraftPhotos: (photos: string[]) => void;
  setDraftPayment: (method: PaymentMethod) => void;
  setDraftMode: (mode: JobMode) => void;
  clearDraft: () => void;
  publishJob: (
    preview: AiPreview,
    text: string,
    location?: PublishLocation,
    paymentMethod?: PaymentMethod,
    stops?: JobStop[],
  ) => Promise<Job>;
  claimJob: (id: string) => Promise<Job | undefined>;
  makeOffer: (jobId: string, amount: number, message: string) => Promise<void>;
  respondOffer: (offerId: string, accept: boolean) => Promise<void>;
  sendMessage: (jobId: string, text: string, file?: File) => Promise<void>;
  checkIn: (jobId: string, lat: number, lng: number, accuracy?: number) => Promise<void>;
  toggleChecklist: (jobId: string, itemId: string) => void;
  uploadProof: (jobId: string, file: File, stopId?: string) => Promise<void>;
  uploadDisputeEvidence: (jobId: string, file: File) => Promise<void>;
  submitProofLink: (jobId: string, url: string, stopId?: string) => Promise<void>;
  submitProof: (jobId: string) => Promise<void>;
  confirmJob: (jobId: string) => Promise<void>;
  cancelJob: (jobId: string) => Promise<void>;
  openDispute: (jobId: string, reason: string, chronology: string) => Promise<void>;
  requestRevision: (jobId: string, note: string) => Promise<void>;
  submitReview: (jobId: string, rating: number, comment?: string) => Promise<void>;
  updateProfile: (patch: { name?: string; bio?: string }) => Promise<void>;
  uploadAvatar: (file: File) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  reportJob: (jobId: string, reason: string, note?: string) => Promise<void>;
  startIdentityVerification: () => Promise<string>;
  completeDemoIdentity: () => Promise<void>;
  completeDemoPhone: () => Promise<void>;
  topup: (input: number | DemoTopupInput) => Promise<number | undefined>;
  grantDemoPoints: (points?: number) => Promise<number | undefined>;
  redeem: (points: number) => Promise<void>;
  withdraw: (amount: number) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  resetDemo: () => void;
  getJob: (id: string) => Job | undefined;
  loadJob: (id: string) => Promise<Job | null>;
  getChatMessages: (id: string) => ChatMessage[];
};

const DemoContext = createContext<DemoContextValue | null>(null);

function mergeState(saved: Partial<DemoState> | null): DemoState {
  if (!saved) return seedState;
  return {
    ...seedState,
    ...saved,
    draft: { ...seedState.draft, ...saved.draft, loading: false },
    profile: { ...seedState.profile, ...saved.profile },
    chats: { ...seedState.chats, ...saved.chats },
  };
}

function mergeRemote(base: DemoState, remote: Partial<DemoState>): DemoState {
  return {
    ...base,
    ...remote,
    draft: { ...base.draft, ...remote.draft, loading: false },
    profile: remote.profile ?? base.profile,
    chats: remote.chats ?? base.chats,
  };
}

const RPC_ERROR_TEXT: [string, string][] = [
  [
    "COD_NOT_ELIGIBLE",
    "Akun ini belum bisa ambil tugas COD. Butuh email aktif & akun berumur minimal 1 hari. Coba tugas Escrow dulu.",
  ],
  ["CANNOT_CLAIM_OWN_JOB", "Ini tugasmu sendiri, tidak bisa diambil."],
  ["JOB_TAKEN", "Tugas sudah diambil orang lain."],
  ["BLOCKED", "Kamu atau pihak ini saling memblokir, jadi tugas tidak bisa diambil."],
  ["PHONE_REQUIRED", "Verifikasi nomor telepon dulu untuk tugas COD."],
  ["IDENTITY_REQUIRED", "Verifikasi identitas dulu untuk tugas ini. Buka Profil → Verifikasi."],
  ["JOB_NOT_FOUND", "Tugas tidak ditemukan."],
  ["TOO_MANY_ACTIVE_JOBS", "Maksimal 2 tugas aktif. Selesaikan dulu salah satunya."],
  ["ACCOUNT_SUSPENDED", "Akunmu sedang dibekukan."],
  ["COD_AMOUNT", "Nominal tugas COD di luar batas yang diizinkan."],
  ["COD_DEBT_LIMIT", "Tunggakan komisi COD sudah mencapai batas."],
  ["CLAIMS_PAUSED", "Pengambilan tugas sedang dijeda sementara."],
  ["INSUFFICIENT_FUNDS", "Saldo dompetmu kurang untuk menahan dana ini. Top up dulu di Dompet."],
  ["INSUFFICIENT_POINTS", "Poin kamu belum cukup untuk penukaran ini."],
  ["INVALID_POINTS", "Jumlah poin tidak valid. Tukar kelipatan 100 poin."],
  ["WITHDRAWALS_PAUSED", "Penarikan saldo sedang dijeda sementara. Coba lagi nanti."],
  ["INVALID_AMOUNT", "Nominal tidak valid."],
  ["UNAUTHENTICATED", "Masuk dulu untuk melanjutkan."],
];

export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  for (const [code, text] of RPC_ERROR_TEXT) if (raw.includes(code)) return text;
  return raw || "Permintaan ke server gagal.";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      resolve(typeof result === "string" ? (result.split(",")[1] ?? "") : "");
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsDataURL(file);
  });
}

async function uploadChatPhoto(jobId: string, file: File): Promise<string> {
  const data = await fileToBase64(file);
  const response = await fetch("/api/chat/photo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId, contentType: file.type, data }),
  });
  const json = (await response.json()) as { path?: string; error?: string };
  if (!response.ok || !json.path) throw new Error(json.error ?? "Gagal mengunggah foto.");
  return json.path;
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(seedState);
  const [hydrated, setHydrated] = useState(false);
  const [ready, setReady] = useState(false);
  const [remoteUserId, setRemoteUserId] = useState<string | null>(null);
  const [feedHasMore, setFeedHasMore] = useState(false);
  const remoteUserIdRef = useRef<string | null>(null);
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const feedCursorRef = useRef<NearbyCursor | null>(null);
  const redeemIntentRef = useRef<{ points: number; key: string } | null>(null);
  const withdrawIntentRef = useRef<{ amount: number; key: string } | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as Partial<DemoState>) : null;
      setState(mergeState(saved));
    } catch {
      setState(seedState);
    } finally {
      setHydrated(true);
      // Demo mode (no Supabase configured): render immediately from local state.
      if (!getBrowserSupabase()) setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || remoteUserId) return;
    // Never persist demo/seed state when a real backend is configured.
    if (getBrowserSupabase()) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // localStorage penuh atau mode privat: demo tetap berjalan di memori.
    }
  }, [state, hydrated, remoteUserId]);

  const refreshRemote = useCallback(async (userId?: string) => {
    const client = supabaseRef.current;
    const id = userId ?? remoteUserIdRef.current;
    if (!client || !id) return;
    try {
      const remote = await loadRemoteState(client, id, activeCenter());
      feedCursorRef.current = remote.feedCursor ?? null;
      setFeedHasMore(Boolean(remote.feedHasMore));
      setState((prev) => mergeRemote(prev, remote));
    } catch (error) {
      toast.error(`Gagal memuat data server: ${errorMessage(error)}`);
    }
  }, []);

  useEffect(() => {
    const client = getBrowserSupabase();
    if (!client) return;
    supabaseRef.current = client;
    let active = true;
    client.auth.getUser().then(async (result: { data: { user: { id: string } | null } }) => {
      const user = result.data.user;
      if (!active) return;
      if (!user) {
        setReady(true);
        return;
      }
      remoteUserIdRef.current = user.id;
      setRemoteUserId(user.id);
      await refreshRemote(user.id);
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, [refreshRemote]);

  useEffect(() => {
    const handleLocationChange = () => {
      void refreshRemote();
    };
    window.addEventListener(LOCATION_CHANGED_EVENT, handleLocationChange);
    return () => window.removeEventListener(LOCATION_CHANGED_EVENT, handleLocationChange);
  }, [refreshRemote]);

  // Job ids whose chat/offers we subscribe to. Realtime postgres_changes only
  // supports one equality filter per listener, so scope per job instead of
  // streaming every row of the table to every client.
  const chatJobIdsKey = useMemo(
    () =>
      [
        ...new Set([
          ...state.mine.map((job) => job.id),
          ...state.offers.map((offer) => offer.jobId),
        ]),
      ]
        .slice(0, 20)
        .sort()
        .join(","),
    [state.mine, state.offers],
  );

  useEffect(() => {
    const client = supabaseRef.current;
    const userId = remoteUserId;
    if (!client || !userId) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void refreshRemote();
      }, 400);
    };

    const chatJobIds = chatJobIdsKey ? chatJobIdsKey.split(",") : [];
    let channel = client
      .channel(`live:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        schedule,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "micro_jobs", filter: `requester_id=eq.${userId}` },
        schedule,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "micro_jobs", filter: `solver_id=eq.${userId}` },
        schedule,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "job_offers", filter: `solver_id=eq.${userId}` },
        schedule,
      );
    for (const jobId of chatJobIds) {
      channel = channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "job_messages", filter: `job_id=eq.${jobId}` },
          schedule,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "job_offers", filter: `job_id=eq.${jobId}` },
          schedule,
        );
    }
    channel.subscribe();

    // Fallback poll keeps chat/notifications fresh if realtime is unavailable.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshRemote();
    }, 20_000);
    const onFocus = () => void refreshRemote();
    window.addEventListener("focus", onFocus);

    return () => {
      if (timer) clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      void client.removeChannel(channel);
    };
  }, [remoteUserId, refreshRemote, chatJobIdsKey]);

  const refresh = useCallback(() => {
    void refreshRemote();
  }, [refreshRemote]);

  const remoteContext = useCallback(() => {
    const client = supabaseRef.current;
    const id = remoteUserIdRef.current;
    return client && id ? { client, id } : null;
  }, []);

  const runRemote = useCallback(
    async (task: (client: SupabaseClient, id: string) => Promise<unknown>) => {
      const ctx = remoteContext();
      if (!ctx) return false;
      await task(ctx.client, ctx.id);
      await refreshRemote();
      return true;
    },
    [refreshRemote, remoteContext],
  );

  const loadMoreFeed = useCallback(async () => {
    const ctx = remoteContext();
    const cursor = feedCursorRef.current;
    if (!ctx || !cursor) {
      setFeedHasMore(false);
      return;
    }
    try {
      const page = await loadFeedMore(ctx.client, ctx.id, activeCenter(), cursor);
      feedCursorRef.current = page.cursor ?? null;
      setFeedHasMore(page.hasMore);
      setState((prev) => {
        const seen = new Set(prev.feed.map((job) => job.id));
        const extra = page.jobs.filter((job) => !seen.has(job.id));
        return { ...prev, feed: [...prev.feed, ...extra] };
      });
    } catch (error) {
      toast.error(`Gagal memuat feed: ${errorMessage(error)}`);
    }
  }, [remoteContext]);

  const _notify = useCallback((item: Omit<Notification, "id" | "read" | "time">) => {
    setState((prev) => ({
      ...prev,
      notifications: [
        { ...item, id: uid("notif"), read: false, time: "Baru saja" },
        ...prev.notifications,
      ],
    }));
  }, []);

  const analyze = useCallback(
    async (text: string, category?: JobCategory, captchaToken?: string) => {
      setState((prev) => ({
        ...prev,
        draft: { ...prev.draft, text, category, loading: true, error: undefined },
      }));
      try {
        const response = await fetch("/api/ai/analyze", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, category, captchaToken }),
        });
        const data = (await response.json()) as { preview?: AiPreview; error?: string };
        if (!response.ok || !data.preview) throw new Error(data.error ?? "Analisis gagal.");
        setState((prev) => ({
          ...prev,
          draft: { ...prev.draft, text, category, preview: data.preview ?? null, loading: false },
        }));
        return data.preview;
      } catch (error) {
        setState((prev) => ({
          ...prev,
          draft: {
            ...prev.draft,
            text,
            category,
            loading: false,
            error: error instanceof Error ? error.message : "Analisis gagal.",
          },
        }));
        return null;
      }
    },
    [],
  );

  const setDraftText = useCallback((text: string) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, text } }));
  }, []);

  const setDraftPhotos = useCallback((photos: string[]) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, photos } }));
  }, []);

  const setDraftPayment = useCallback((method: PaymentMethod) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, paymentMethod: method } }));
  }, []);

  const setDraftMode = useCallback((mode: JobMode) => {
    setState((prev) => ({
      ...prev,
      // Tugas online wajib escrow.
      draft: {
        ...prev.draft,
        mode,
        paymentMethod: mode === "online" ? "escrow" : prev.draft.paymentMethod,
      },
    }));
  }, []);

  const clearDraft = useCallback(() => {
    setState((prev) => ({ ...prev, draft: seedState.draft }));
  }, []);

  const publishJob = useCallback(
    async (
      preview: AiPreview,
      text: string,
      location?: PublishLocation,
      paymentMethod: PaymentMethod = "escrow",
      stops?: JobStop[],
    ) => {
      const price = Math.round((preview.priceMin + preview.priceMax) / 2_000) * 1_000;
      const points = rewardPoints(preview.estimatedMinutes);
      const stopViews: JobStopView[] | undefined = stops?.map((stop, index) => ({
        id: `stop-${index}`,
        kind: stop.kind,
        label: stop.label,
        area: stop.area ?? location?.label ?? "",
        address: stop.address,
        notes: stop.notes,
        lat: stop.lat,
        lng: stop.lng,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`,
      }));
      const base: Omit<Job, "id"> = {
        title: preview.title,
        description: text,
        category: preview.category,
        mode: preview.mode,
        status: "open",
        price,
        points,
        paymentMethod,
        commission: paymentMethod === "cod" ? Math.round(price * 0.1) : 0,
        distanceM: 300,
        location: location?.label ?? "Dago, Bandung",
        area: location?.label ?? "Dago, Bandung",
        lat: location?.lat,
        lng: location?.lng,
        isRoute: Boolean(stopViews?.length),
        stops: stopViews,
        postedAt: "Baru saja",
        duration: preview.estimatedMinutes,
        skills: preview.skills,
        checklist: preview.checklist.map((item) => ({ ...item, done: false })),
        photos: state.draft.photos ?? [],
        poster: {
          name: state.profile.name,
          initials: state.profile.initials,
          rating: state.profile.rating,
          verified: true,
        },
        role: "requester",
      };

      if (remoteContext()) {
        const response = await fetch("/api/jobs/publish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            preview,
            description: text,
            location,
            paymentMethod,
            stops,
            photos: state.draft.photos,
          }),
        });
        const data = (await response.json()) as {
          jobId?: string;
          status?: string;
          error?: string;
        };
        if (!response.ok || !data.jobId) {
          throw new Error(data.error ?? "Gagal menerbitkan tugas.");
        }
        await refreshRemote();
        const status: JobStatus = data.status === "open" ? "open" : "needs_review";
        const job: Job = { ...base, id: data.jobId, status };
        return job;
      }

      const id = uid("job");
      const job: Job = { ...base, id };

      setState((prev) => ({
        ...prev,
        feed: [job, ...prev.feed],
        mine: [job, ...prev.mine],
        draft: seedState.draft,
        lastPublishedId: id,
        notifications: [
          {
            id: uid("notif"),
            title: "Tugas berhasil tayang",
            body: `${job.title} sudah bisa dilihat Solver di sekitarmu.`,
            time: "Baru saja",
            icon: "check-circle",
            tone: "success",
            read: false,
            href: `/tugas/${job.id}`,
          },
          ...prev.notifications,
        ],
      }));
      return job;
    },
    [state.profile, state.draft.photos, remoteContext, refreshRemote],
  );

  const claimJob = useCallback(
    async (id: string): Promise<Job | undefined> => {
      const source = findJob(state, id);
      if (!source) return undefined;
      const ctx = remoteContext();
      if (ctx) {
        const rows = (await claimJobRpc(ctx.client, id)) as { id: string; status: string }[] | null;
        await refreshRemote();
        const row = Array.isArray(rows) ? rows[0] : null;
        return {
          ...source,
          role: "solver",
          status: (row?.status as JobStatus) ?? "in_progress",
        };
      }
      if (state.mine.some((job) => job.id === id)) return source;
      const claimed: Job = {
        ...source,
        role: "solver",
        status: "in_progress",
        checklist: source.checklist.map((item) => ({ ...item, done: false })),
      };
      setState((prev) => ({
        ...prev,
        feed: prev.feed.map((job) => (job.id === id ? { ...job, status: "claimed" } : job)),
        mine: [claimed, ...prev.mine],
        chats: {
          ...prev.chats,
          [id]: [
            {
              id: uid("msg"),
              from: "them",
              text: "Halo, terima kasih sudah mengambil tugas ini. Lokasi persis akan terbuka setelah dana di escrow.",
              time: nowTime(),
            },
          ],
        },
        notifications: [
          {
            id: uid("notif"),
            title: "Tugas berhasil diklaim",
            body: `Kamu mengambil "${source.title}". Segera check-in saat tiba.`,
            time: "Baru saja",
            icon: "check-circle",
            tone: "success",
            read: false,
            href: `/tugas/${id}`,
          },
          ...prev.notifications,
        ],
      }));
      return claimed;
    },
    [state, remoteContext, refreshRemote],
  );

  const makeOffer = useCallback(
    async (jobId: string, amount: number, message: string) => {
      if (await runRemote((client) => submitOfferRpc(client, jobId, amount, message))) return;
      setState((prev) => ({
        ...prev,
        offers: [
          {
            id: uid("offer"),
            jobId,
            amount,
            message,
            createdAt: "Baru saja",
            status: "pending",
          },
          ...prev.offers,
        ],
        notifications: [
          {
            id: uid("notif"),
            title: "Tawaran terkirim",
            body: `Tawaran ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)} menunggu jawaban requester.`,
            time: "Baru saja",
            icon: "handshake",
            tone: "primary",
            read: false,
            href: `/tugas/${jobId}/tawar`,
          },
          ...prev.notifications,
        ],
      }));
    },
    [runRemote],
  );

  const respondOffer = useCallback(
    async (offerId: string, accept: boolean): Promise<void> => {
      const ctx = remoteContext();
      if (ctx) {
        await respondOfferRpc(ctx.client, offerId, accept);
        await refreshRemote();
        return;
      }
      setState((prev) => ({
        ...prev,
        offers: prev.offers.map((offer) =>
          offer.id === offerId ? { ...offer, status: accept ? "accepted" : "declined" } : offer,
        ),
      }));
    },
    [remoteContext, refreshRemote],
  );

  const sendMessage = useCallback(
    async (jobId: string, text: string, file?: File) => {
      const clean = text.trim();
      if (!clean && !file) return;
      const image = file ? await normalizeImageFile(file) : undefined;
      const ctx = remoteContext();
      if (ctx) {
        const imagePath = image ? await uploadChatPhoto(jobId, image) : undefined;
        await sendJobMessage(ctx.client, jobId, ctx.id, clean, imagePath);
        await refreshRemote();
        return;
      }
      const imageUrl = image ? `data:${image.type};base64,${await fileToBase64(image)}` : undefined;
      const mine: ChatMessage = {
        id: uid("msg"),
        from: "me",
        text: clean,
        imageUrl,
        time: nowTime(),
      };
      setState((prev) => ({
        ...prev,
        chats: { ...prev.chats, [jobId]: [...(prev.chats[jobId] ?? []), mine] },
      }));

      window.setTimeout(() => {
        const reply: ChatMessage = {
          id: uid("msg"),
          from: "them",
          text: "Siap, aku cek dulu ya. Kalau ada perubahan nanti aku kabari lewat chat ini.",
          time: nowTime(),
        };
        setState((prev) => ({
          ...prev,
          chats: { ...prev.chats, [jobId]: [...(prev.chats[jobId] ?? []), reply] },
        }));
      }, 900);
    },
    [remoteContext, refreshRemote],
  );

  const checkIn = useCallback(
    async (jobId: string, lat: number, lng: number, accuracy = 12) => {
      if (await runRemote((client) => startJobRpc(client, jobId, lat, lng, accuracy))) {
        setState((prev) => ({
          ...prev,
          checkIn: { jobId, at: new Date().toISOString(), accuracy },
        }));
        return;
      }
      setState((prev) => ({
        ...prev,
        checkIn: { jobId, at: new Date().toISOString(), accuracy },
        mine: prev.mine.map((job) => (job.id === jobId ? { ...job, status: "in_progress" } : job)),
        notifications: [
          {
            id: uid("notif"),
            title: "Check-in berhasil",
            body: "Lokasi kamu sudah sesuai radius tugas. Selamat mengerjakan!",
            time: "Baru saja",
            icon: "my-location",
            tone: "success",
            read: false,
            href: `/tugas/${jobId}/kerjakan`,
          },
          ...prev.notifications,
        ],
      }));
    },
    [runRemote],
  );

  const toggleChecklist = useCallback((jobId: string, itemId: string) => {
    setState((prev) => ({
      ...prev,
      mine: prev.mine.map((job) =>
        job.id === jobId
          ? {
              ...job,
              checklist: job.checklist.map((item) =>
                item.id === itemId ? { ...item, done: !item.done } : item,
              ),
            }
          : job,
      ),
    }));
  }, []);

  const uploadProof = useCallback(
    async (jobId: string, file: File, stopId?: string): Promise<void> => {
      const normalized = await normalizeImageFile(file);
      if (remoteContext()) {
        const data = await fileToBase64(normalized);
        const response = await fetch("/api/jobs/proof", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jobId,
            stopId,
            fileName: normalized.name,
            contentType: normalized.type,
            data,
          }),
        });
        const json = (await response.json()) as { path?: string; error?: string };
        if (!response.ok || !json.path) throw new Error(json.error ?? "Gagal mengunggah bukti.");
        await refreshRemote();
        return;
      }
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId
            ? {
                ...job,
                proofs: [...(job.proofs ?? []), { label: normalized.name, stopId }],
                proofPhotos: [...(job.proofPhotos ?? []), normalized.name],
              }
            : job,
        ),
      }));
    },
    [remoteContext, refreshRemote],
  );

  const uploadDisputeEvidence = useCallback(
    async (jobId: string, file: File): Promise<void> => {
      const normalized = await normalizeImageFile(file);
      if (remoteContext()) {
        const data = await fileToBase64(normalized);
        const response = await fetch("/api/disputes/evidence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            jobId,
            fileName: normalized.name,
            contentType: normalized.type,
            data,
          }),
        });
        const json = (await response.json()) as { path?: string; error?: string };
        if (!response.ok || !json.path)
          throw new Error(json.error ?? "Gagal mengunggah bukti sengketa.");
        await refreshRemote();
        return;
      }
      const label = normalized.name ? `Bukti · ${normalized.name}` : "Bukti sengketa";
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId
            ? {
                ...job,
                proofs: [...(job.proofs ?? []), { label, uploaderId: "demo", kind: "photo" }],
                proofPhotos: [...(job.proofPhotos ?? []), label],
              }
            : job,
        ),
      }));
    },
    [remoteContext, refreshRemote],
  );

  const submitProofLink = useCallback(
    async (jobId: string, url: string, stopId?: string): Promise<void> => {
      const link = url.trim();
      if (!/^https?:\/\/\S+$/i.test(link)) {
        throw new Error("Link harus diawali http:// atau https://");
      }
      if (remoteContext()) {
        const response = await fetch("/api/jobs/proof", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jobId, stopId, link }),
        });
        const json = (await response.json()) as { path?: string; error?: string };
        if (!response.ok || !json.path)
          throw new Error(json.error ?? "Gagal menyimpan link bukti.");
        await refreshRemote();
        return;
      }
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId
            ? {
                ...job,
                proofs: [...(job.proofs ?? []), { label: link, stopId }],
                proofPhotos: [...(job.proofPhotos ?? []), link],
              }
            : job,
        ),
      }));
    },
    [remoteContext, refreshRemote],
  );

  const submitProof = useCallback(
    async (jobId: string) => {
      if (remoteContext()) {
        const job = findJob(state, jobId);
        const checklist =
          job?.checklist.map((item) => ({
            id: item.id,
            label: item.label,
            done: Boolean(item.done),
          })) ?? null;
        if (await runRemote((client) => submitJobRpc(client, jobId, checklist))) return;
      }
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId ? { ...job, status: "submitted", submittedAt: "Baru saja" } : job,
        ),
        notifications: [
          {
            id: uid("notif"),
            title: "Bukti terkirim",
            body: "Requester tugas akan meninjau bukti pekerjaanmu. Dana tetap aman di escrow.",
            time: "Baru saja",
            icon: "upload-file",
            tone: "info",
            read: false,
            href: `/tugas/${jobId}/tinjau`,
          },
          ...prev.notifications,
        ],
      }));
    },
    [remoteContext, runRemote, state],
  );

  const confirmJob = useCallback(
    async (jobId: string) => {
      if (await runRemote((client) => confirmJobRpc(client, jobId))) return;
      setState((prev) => {
        const job = prev.mine.find((item) => item.id === jobId);
        if (!job) return prev;
        const entry: LedgerEntry = {
          id: uid("ledger"),
          title: "Pencairan tugas",
          detail: `Baru saja · ${job.title}`,
          amount: job.price,
          time: "Baru saja",
          tone: "in",
          status: "Masuk",
        };
        return {
          ...prev,
          mine: prev.mine.map((item) =>
            item.id === jobId ? { ...item, status: "completed", completedAt: "Baru saja" } : item,
          ),
          feed: prev.feed.map((item) =>
            item.id === jobId ? { ...item, status: "completed" } : item,
          ),
          balance: prev.balance + job.price,
          escrow: Math.max(0, prev.escrow - job.price),
          points: prev.points + job.points,
          ledger: [entry, ...prev.ledger],
          notifications: [
            {
              id: uid("notif"),
              title: "Pekerjaan selesai",
              body: `Upah ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(job.price)} sudah masuk ke dompetmu.`,
              time: "Baru saja",
              icon: "check-circle",
              tone: "success",
              read: false,
              href: `/tugas/${jobId}/selesai`,
            },
            ...prev.notifications,
          ],
        };
      });
    },
    [runRemote],
  );

  const cancelJob = useCallback(
    async (jobId: string) => {
      if (await runRemote((client) => cancelJobRpc(client, jobId, "Dibatalkan dari aplikasi")))
        return;
      setState((prev) => {
        const job = findJob(prev, jobId);
        if (!job) return prev;
        return {
          ...prev,
          mine: prev.mine.map((item) =>
            item.id === jobId ? { ...item, status: "cancelled" } : item,
          ),
          feed: prev.feed.map((item) =>
            item.id === jobId ? { ...item, status: "cancelled" } : item,
          ),
          notifications: [
            {
              id: uid("notif"),
              title: "Tugas dibatalkan",
              body: `"${job.title}" dibatalkan. Dana escrow dikembalikan sesuai ketentuan.`,
              time: "Baru saja",
              icon: "x",
              tone: "warning",
              read: false,
              href: "/tugasku",
            },
            ...prev.notifications,
          ],
        };
      });
    },
    [runRemote],
  );

  const openDispute = useCallback(
    async (jobId: string, reason: string, chronology: string) => {
      if (
        await runRemote((client) =>
          openDisputeRpc(client, jobId, `${reason}: ${chronology}`.slice(0, 500)),
        )
      )
        return;
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId
            ? { ...job, status: "disputed", dispute: { reason, chronology, status: "review" } }
            : job,
        ),
        notifications: [
          {
            id: uid("notif"),
            title: "Sengketa dibuka",
            body: "Admin akan meninjau bukti dari kedua pihak. Dana tetap tertahan di escrow.",
            time: "Baru saja",
            icon: "gavel",
            tone: "warning",
            read: false,
            href: `/tugas/${jobId}/sengketa`,
          },
          ...prev.notifications,
        ],
      }));
    },
    [runRemote],
  );

  const requestRevision = useCallback(
    async (jobId: string, note: string) => {
      if (await runRemote((client) => requestRevisionRpc(client, jobId, note))) return;
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId ? { ...job, status: "in_progress", submittedAt: undefined } : job,
        ),
        notifications: [
          {
            id: uid("notif"),
            title: "Revisi diminta",
            body: "Solver akan memperbaiki pekerjaan sesuai catatanmu.",
            time: "Baru saja",
            icon: "refresh",
            tone: "warning",
            read: false,
            href: `/tugas/${jobId}/chat`,
          },
          ...prev.notifications,
        ],
      }));
    },
    [runRemote],
  );

  const submitReview = useCallback(
    async (jobId: string, rating: number, comment?: string) => {
      const handled = await runRemote(async (client, id) => {
        const parties = await getJobParties(client, jobId);
        const revieweeId = parties
          ? parties.requester_id === id
            ? parties.solver_id
            : parties.requester_id
          : null;
        if (!revieweeId) throw new Error("Pihak tugas tidak ditemukan.");
        await submitReviewRpc(client, {
          jobId,
          reviewerId: id,
          revieweeId,
          rating,
          comment,
        });
      });
      if (handled) return;
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId ? { ...job, review: { rating, comment } } : job,
        ),
      }));
    },
    [runRemote],
  );

  const updateProfile = useCallback(
    async (patch: { name?: string; bio?: string }) => {
      const ctx = remoteContext();
      if (ctx) {
        await updateProfileRpc(ctx.client, ctx.id, { fullName: patch.name, bio: patch.bio });
        await refreshRemote();
        return;
      }
      setState((prev) => {
        const name = patch.name?.trim() || prev.profile.name;
        return {
          ...prev,
          profile: {
            ...prev.profile,
            name,
            initials: name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() ?? "")
              .join(""),
            bio: patch.bio ?? prev.profile.bio,
          },
        };
      });
    },
    [remoteContext, refreshRemote],
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      const normalized = await normalizeImageFile(file);
      if (normalized.size > 5 * 1024 * 1024) {
        throw new Error("Foto profil terlalu besar setelah diproses. Coba gambar lain.");
      }
      const ext = normalized.type === "image/png" ? "png" : "jpg";
      const mime = normalized.type === "image/png" ? "image/png" : "image/jpeg";
      const ctx = remoteContext();
      if (ctx) {
        const path = `${ctx.id}/avatar-${Date.now()}.${ext}`;
        const upload = await ctx.client.storage
          .from("avatars")
          .upload(path, normalized, { contentType: mime, upsert: false });
        if (upload.error) throw new Error(upload.error.message);
        const { data } = ctx.client.storage.from("avatars").getPublicUrl(path);
        await updateProfileRpc(ctx.client, ctx.id, { avatarUrl: data.publicUrl });
        await refreshRemote();
        return;
      }
      const url = `data:${mime};base64,${await fileToBase64(normalized)}`;
      setState((prev) => ({ ...prev, profile: { ...prev.profile, avatarUrl: url } }));
    },
    [remoteContext, refreshRemote],
  );

  const blockUser = useCallback(
    async (targetId: string) => {
      const ctx = remoteContext();
      if (ctx) {
        await blockUserRpc(ctx.client, ctx.id, targetId);
        await refreshRemote();
        return;
      }
      setState((prev) => ({
        ...prev,
        blockedUserIds: [...new Set([...(prev.blockedUserIds ?? []), targetId])],
      }));
    },
    [remoteContext, refreshRemote],
  );

  const unblockUser = useCallback(
    async (targetId: string) => {
      const ctx = remoteContext();
      if (ctx) {
        await unblockUserRpc(ctx.client, ctx.id, targetId);
        await refreshRemote();
        return;
      }
      setState((prev) => ({
        ...prev,
        blockedUserIds: (prev.blockedUserIds ?? []).filter((id) => id !== targetId),
      }));
    },
    [remoteContext, refreshRemote],
  );

  const reportJob = useCallback(
    async (jobId: string, reason: string, note?: string) => {
      const ctx = remoteContext();
      if (ctx) {
        await reportJobRpc(ctx.client, { jobId, reporterId: ctx.id, reason, note });
        return;
      }
      toast.success("Laporan diterima. Tim akan meninjau.");
    },
    [remoteContext],
  );

  const startIdentityVerification = useCallback(async () => {
    const ctx = remoteContext();
    if (!ctx) return "/profil/verifikasi?session=demo";
    const response = await fetch("/api/identity/start", { method: "POST" });
    const json = (await response.json()) as { redirectUrl?: string; error?: string };
    if (!response.ok || !json.redirectUrl) {
      throw new Error(json.error ?? "Gagal memulai verifikasi.");
    }
    return json.redirectUrl;
  }, [remoteContext]);

  const completeDemoIdentity = useCallback(async () => {
    const ctx = remoteContext();
    if (ctx) {
      await refreshRemote();
      return;
    }
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, verified: true, identityStatus: "verified" },
      notifications: [
        {
          id: uid("notif"),
          title: "Identitas terverifikasi",
          body: "KTP dan wajahmu sudah cocok. Badge terverifikasi aktif di profil.",
          time: "Baru saja",
          icon: "check-circle",
          tone: "success",
          read: false,
          href: "/profil",
        },
        ...prev.notifications,
      ],
    }));
  }, [remoteContext, refreshRemote]);

  const completeDemoPhone = useCallback(async () => {
    if (remoteContext()) {
      await refreshRemote();
      return;
    }
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, phoneVerified: true },
      notifications: [
        {
          id: uid("notif"),
          title: "Nomor telepon terverifikasi",
          body: "Nomor teleponmu sekarang aktif untuk keamanan tugas offline.",
          time: "Baru saja",
          icon: "install-mobile",
          tone: "success",
          read: false,
          href: "/profil",
        },
        ...prev.notifications,
      ],
    }));
  }, [remoteContext, refreshRemote]);

  const topup = useCallback(
    async (input: number | DemoTopupInput): Promise<number | undefined> => {
      const amount = typeof input === "number" ? input : Math.round(Number(input.amount));
      if (!Number.isFinite(amount) || amount < DEMO_TOPUP_MIN_IDR || amount > DEMO_TOPUP_MAX_IDR) {
        throw new Error("Nominal top up tidak valid.");
      }
      const method: DemoTopupMethod = typeof input === "number" ? "qris" : (input.method ?? "qris");
      const channel = typeof input === "number" ? undefined : input.channel;
      const idempotencyKey = typeof input === "number" ? undefined : input.idempotencyKey;

      if (remoteContext()) {
        const response = await fetch("/api/wallet/demo-topup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ amount, method, channel, idempotencyKey }),
        });
        const data = (await response.json()) as { balance?: number; error?: string };
        if (!response.ok || typeof data.balance !== "number") {
          throw new Error(data.error ?? "Gagal memproses top up.");
        }
        await refreshRemote();
        return data.balance;
      }

      setState((prev) => ({
        ...prev,
        balance: prev.balance + amount,
        ledger: [
          {
            id: uid("ledger"),
            title: `Top up ${demoTopupMethodLabel(method)}`,
            detail: "Baru saja · Mode simulasi",
            amount,
            time: "Baru saja",
            tone: "in",
            status: "Masuk",
          },
          ...prev.ledger,
        ],
        notifications: [
          {
            id: uid("notif"),
            title: "Top up berhasil",
            body: "Saldo demo bertambah. Dana ini hanya untuk simulasi.",
            time: "Baru saja",
            icon: "wallet",
            tone: "success",
            read: false,
            href: "/dompet",
          },
          ...prev.notifications,
        ],
      }));
      return undefined;
    },
    [remoteContext, refreshRemote],
  );

  const grantDemoPoints = useCallback(
    async (points = 500): Promise<number | undefined> => {
      const clean = Math.round(Number(points));
      if (!Number.isFinite(clean) || clean <= 0) throw new Error("Jumlah poin tidak valid.");

      if (remoteContext()) {
        const response = await fetch("/api/wallet/demo-points", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ points: clean }),
        });
        const data = (await response.json()) as { points?: number; error?: string };
        if (!response.ok || typeof data.points !== "number") {
          throw new Error(data.error ?? "Gagal menambah poin demo.");
        }
        await refreshRemote();
        return data.points;
      }

      setState((prev) => ({
        ...prev,
        points: prev.points + clean,
        notifications: [
          {
            id: uid("notif"),
            title: "Poin demo ditambahkan",
            body: `${clean} poin demo siap ditukar menjadi saldo.`,
            time: "Baru saja",
            icon: "star-fill",
            tone: "info",
            read: false,
            href: "/dompet",
          },
          ...prev.notifications,
        ],
      }));
      return undefined;
    },
    [remoteContext, refreshRemote],
  );

  const redeem = useCallback(
    async (points: number) => {
      const previous = redeemIntentRef.current;
      const key = previous?.points === points ? previous.key : `redeem:${uid("intent")}`;
      redeemIntentRef.current = { points, key };
      if (await runRemote((client) => redeemPoints(client, points, key))) {
        redeemIntentRef.current = null;
        return;
      }
      setState((prev) => {
        if (points > prev.points) return prev;
        const value = points * 10;
        return {
          ...prev,
          points: prev.points - points,
          balance: prev.balance + value,
          ledger: [
            {
              id: uid("ledger"),
              title: "Tukar poin",
              detail: `${points} poin ditukar ke saldo`,
              amount: value,
              time: "Baru saja",
              tone: "in",
              status: "Masuk",
            },
            ...prev.ledger,
          ],
          notifications: [
            {
              id: uid("notif"),
              title: "Poin berhasil ditukar",
              body: `${points} poin menjadi ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value)} saldo.`,
              time: "Baru saja",
              icon: "sparkles",
              tone: "warning",
              read: false,
              href: "/dompet",
            },
            ...prev.notifications,
          ],
        };
      });
      redeemIntentRef.current = null;
    },
    [runRemote],
  );

  const withdraw = useCallback(
    async (amount: number) => {
      if (amount <= 0) throw new Error("Nominal penarikan tidak valid.");
      if (amount > state.balance) throw new Error("Saldo tidak cukup.");
      const previous = withdrawIntentRef.current;
      const key = previous?.amount === amount ? previous.key : `withdraw:${uid("intent")}`;
      withdrawIntentRef.current = { amount, key };
      if (await runRemote((client) => requestWithdrawalRpc(client, amount, key))) {
        withdrawIntentRef.current = null;
        return;
      }
      setState((prev) => {
        if (amount > prev.balance) return prev;
        return {
          ...prev,
          balance: prev.balance - amount,
          ledger: [
            {
              id: uid("ledger"),
              title: "Penarikan saldo",
              detail: "Diajukan ke rekening",
              amount: -amount,
              time: "Baru saja",
              tone: "out",
              status: "Diproses",
            },
            ...prev.ledger,
          ],
          notifications: [
            {
              id: uid("notif"),
              title: "Penarikan diajukan",
              body: `${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount)} sedang diproses.`,
              time: "Baru saja",
              icon: "payments",
              tone: "info",
              read: false,
              href: "/dompet",
            },
            ...prev.notifications,
          ],
        };
      });
      withdrawIntentRef.current = null;
    },
    [runRemote, state.balance],
  );

  const markRead = useCallback(
    async (id: string) => {
      if (await runRemote((client, userId) => markNotificationRead(client, userId, id))) return;
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((item) =>
          item.id === id ? { ...item, read: true } : item,
        ),
      }));
    },
    [runRemote],
  );

  const markAllRead = useCallback(async () => {
    if (await runRemote((client, userId) => markAllNotificationsRead(client, userId))) return;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) => ({ ...item, read: true })),
    }));
  }, [runRemote]);

  const resetDemo = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    setState(seedState);
  }, []);

  const getJob = useCallback((id: string) => findJob(state, id), [state]);
  const loadJob = useCallback(
    async (id: string): Promise<Job | null> => {
      const ctx = remoteContext();
      if (!ctx) return null;
      try {
        const job = await fetchJobById(ctx.client, ctx.id, id);
        if (!job) return null;
        setState((prev) =>
          prev.feed.some((item) => item.id === job.id) ||
          prev.mine.some((item) => item.id === job.id)
            ? prev
            : { ...prev, feed: [job, ...prev.feed] },
        );
        return job;
      } catch {
        return null;
      }
    },
    [remoteContext],
  );
  const getChatMessages = useCallback((id: string) => getChat(state, id), [state]);

  const unread = useMemo(
    () => state.notifications.filter((item) => !item.read).length,
    [state.notifications],
  );
  const userId = remoteUserId ?? "demo";

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      hydrated,
      userId,
      unread,
      feedHasMore,
      refresh,
      loadMoreFeed,
      analyze,
      setDraftText,
      setDraftPhotos,
      setDraftPayment,
      setDraftMode,
      clearDraft,
      publishJob,
      claimJob,
      makeOffer,
      respondOffer,
      sendMessage,
      checkIn,
      toggleChecklist,
      uploadProof,
      uploadDisputeEvidence,
      submitProofLink,
      submitProof,
      confirmJob,
      cancelJob,
      openDispute,
      requestRevision,
      submitReview,
      updateProfile,
      uploadAvatar,
      blockUser,
      unblockUser,
      reportJob,
      startIdentityVerification,
      completeDemoIdentity,
      completeDemoPhone,
      topup,
      grantDemoPoints,
      redeem,
      withdraw,
      markRead,
      markAllRead,
      resetDemo,
      getJob,
      loadJob,
      getChatMessages,
    }),
    [
      state,
      hydrated,
      userId,
      unread,
      feedHasMore,
      refresh,
      loadMoreFeed,
      analyze,
      setDraftText,
      setDraftPhotos,
      setDraftPayment,
      setDraftMode,
      clearDraft,
      publishJob,
      claimJob,
      makeOffer,
      respondOffer,
      sendMessage,
      checkIn,
      toggleChecklist,
      uploadProof,
      uploadDisputeEvidence,
      submitProofLink,
      submitProof,
      confirmJob,
      cancelJob,
      openDispute,
      requestRevision,
      submitReview,
      updateProfile,
      uploadAvatar,
      blockUser,
      unblockUser,
      reportJob,
      startIdentityVerification,
      completeDemoIdentity,
      completeDemoPhone,
      topup,
      grantDemoPoints,
      redeem,
      withdraw,
      markRead,
      markAllRead,
      resetDemo,
      getJob,
      loadJob,
      getChatMessages,
    ],
  );

  if (!ready) {
    return (
      <div className="app-loading" role="status" aria-live="polite">
        <div className="app-loading-inner">
          <span className="app-loading-logo">
            <span className="app-loading-ring" aria-hidden="true" />
            <span className="app-loading-mark" aria-hidden="true">
              <Icon name="handshake" />
            </span>
          </span>
          <span className="app-loading-name">
            <span>Siap</span>suruh
          </span>
          <span className="app-loading-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="app-loading-text">Menyiapkan akunmu…</span>
        </div>
      </div>
    );
  }

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo harus dipakai di dalam DemoProvider.");
  return context;
}
