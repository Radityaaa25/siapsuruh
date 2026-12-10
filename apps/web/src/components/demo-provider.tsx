"use client";

import {
  addJobProof,
  cancelJob as cancelJobRpc,
  claimJob as claimJobRpc,
  confirmJob as confirmJobRpc,
  getJobParties,
  markAllNotificationsRead,
  markNotificationRead,
  openDispute as openDisputeRpc,
  redeemPoints,
  sendJobMessage,
  startJob as startJobRpc,
  submitJob as submitJobRpc,
  submitOffer as submitOfferRpc,
  submitReview as submitReviewRpc,
} from "@siapsuruh/db/commands";
import type { AiPreview, JobCategory, JobStatus } from "@siapsuruh/validators";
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
import { rewardPoints } from "@/lib/job-meta";
import { loadRemoteState } from "@/lib/supabase/app-data";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { ChatMessage, DemoState, Job, LedgerEntry, Notification } from "@/lib/types";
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

type DemoContextValue = {
  state: DemoState;
  hydrated: boolean;
  unread: number;
  refresh: () => void;
  analyze: (text: string, category?: JobCategory) => Promise<AiPreview | null>;
  setDraftText: (text: string) => void;
  setDraftPhotos: (photos: string[]) => void;
  setDraftPayment: (method: PaymentMethod) => void;
  clearDraft: () => void;
  publishJob: (
    preview: AiPreview,
    text: string,
    location?: PublishLocation,
    paymentMethod?: PaymentMethod,
  ) => Promise<Job>;
  claimJob: (id: string) => Job | undefined;
  makeOffer: (jobId: string, amount: number, message: string) => void;
  sendMessage: (jobId: string, text: string) => void;
  checkIn: (jobId: string, accuracy?: number) => void;
  toggleChecklist: (jobId: string, itemId: string) => void;
  uploadProof: (jobId: string, fileName: string) => void;
  submitProof: (jobId: string) => void;
  confirmJob: (jobId: string) => void;
  cancelJob: (jobId: string) => void;
  openDispute: (jobId: string, reason: string, chronology: string) => void;
  submitReview: (jobId: string, rating: number, comment?: string) => void;
  topup: (amount: number) => void;
  redeem: (points: number) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  resetDemo: () => void;
  getJob: (id: string) => Job | undefined;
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Permintaan ke server gagal.";
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(seedState);
  const [hydrated, setHydrated] = useState(false);
  const [remoteUserId, setRemoteUserId] = useState<string | null>(null);
  const remoteUserIdRef = useRef<string | null>(null);
  const supabaseRef = useRef<SupabaseClient | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as Partial<DemoState>) : null;
      setState(mergeState(saved));
    } catch {
      setState(seedState);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || remoteUserId) return;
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
    client.auth.getUser().then((result: { data: { user: { id: string } | null } }) => {
      const user = result.data.user;
      if (!active || !user) return;
      remoteUserIdRef.current = user.id;
      setRemoteUserId(user.id);
      void refreshRemote(user.id);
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

  const refresh = useCallback(() => {
    void refreshRemote();
  }, [refreshRemote]);

  const remoteContext = useCallback(() => {
    const client = supabaseRef.current;
    const id = remoteUserIdRef.current;
    return client && id ? { client, id } : null;
  }, []);

  const runRemote = useCallback(
    (task: (client: SupabaseClient, id: string) => Promise<unknown>) => {
      const ctx = remoteContext();
      if (!ctx) return false;
      void (async () => {
        try {
          await task(ctx.client, ctx.id);
          await refreshRemote();
        } catch (error) {
          toast.error(errorMessage(error));
        }
      })();
      return true;
    },
    [refreshRemote, remoteContext],
  );

  const _notify = useCallback((item: Omit<Notification, "id" | "read" | "time">) => {
    setState((prev) => ({
      ...prev,
      notifications: [
        { ...item, id: uid("notif"), read: false, time: "Baru saja" },
        ...prev.notifications,
      ],
    }));
  }, []);

  const analyze = useCallback(async (text: string, category?: JobCategory) => {
    setState((prev) => ({
      ...prev,
      draft: { ...prev.draft, text, category, loading: true, error: undefined },
    }));
    try {
      const response = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, category }),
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
  }, []);

  const setDraftText = useCallback((text: string) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, text } }));
  }, []);

  const setDraftPhotos = useCallback((photos: string[]) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, photos } }));
  }, []);

  const setDraftPayment = useCallback((method: PaymentMethod) => {
    setState((prev) => ({ ...prev, draft: { ...prev.draft, paymentMethod: method } }));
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
    ) => {
      const price = Math.round((preview.priceMin + preview.priceMax) / 2_000) * 1_000;
      const points = rewardPoints(preview.estimatedMinutes);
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
    (id: string) => {
      const source = findJob(state, id);
      if (!source) return undefined;
      if (remoteContext()) {
        runRemote((client) => claimJobRpc(client, id));
        const claimed: Job = {
          ...source,
          role: "solver",
          status: "in_progress",
          checklist: source.checklist.map((item) => ({ ...item, done: false })),
        };
        return claimed;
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
    [state, remoteContext, runRemote],
  );

  const makeOffer = useCallback(
    (jobId: string, amount: number, message: string) => {
      if (remoteContext()) {
        runRemote((client) => submitOfferRpc(client, jobId, amount, message));
        return;
      }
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
    [remoteContext, runRemote],
  );

  const sendMessage = useCallback(
    (jobId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (remoteContext()) {
        runRemote((client, id) => sendJobMessage(client, jobId, id, clean));
        return;
      }
      const mine: ChatMessage = { id: uid("msg"), from: "me", text: clean, time: nowTime() };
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
    [remoteContext, runRemote],
  );

  const checkIn = useCallback(
    (jobId: string, accuracy = 12) => {
      if (remoteContext()) {
        runRemote((client) => startJobRpc(client, jobId, -6.9, 107.6, accuracy));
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
    [remoteContext, runRemote],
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
    (jobId: string, fileName: string) => {
      if (remoteContext()) {
        runRemote((client, id) => addJobProof(client, jobId, id, `${jobId}/${fileName}`));
        return;
      }
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId ? { ...job, proofPhotos: [...(job.proofPhotos ?? []), fileName] } : job,
        ),
      }));
    },
    [remoteContext, runRemote],
  );

  const submitProof = useCallback(
    (jobId: string) => {
      if (remoteContext()) {
        const job = findJob(state, jobId);
        const checklist =
          job?.checklist.map((item) => ({
            id: item.id,
            label: item.label,
            done: Boolean(item.done),
          })) ?? null;
        runRemote((client) => submitJobRpc(client, jobId, checklist));
        return;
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
    (jobId: string) => {
      if (remoteContext()) {
        runRemote((client) => confirmJobRpc(client, jobId));
        return;
      }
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
    [remoteContext, runRemote],
  );

  const cancelJob = useCallback(
    (jobId: string) => {
      if (remoteContext()) {
        runRemote((client) => cancelJobRpc(client, jobId, "Dibatalkan dari aplikasi"));
        return;
      }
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
    [remoteContext, runRemote],
  );

  const openDispute = useCallback(
    (jobId: string, reason: string, chronology: string) => {
      if (remoteContext()) {
        runRemote((client) =>
          openDisputeRpc(client, jobId, `${reason}: ${chronology}`.slice(0, 500)),
        );
        return;
      }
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
    [remoteContext, runRemote],
  );

  const submitReview = useCallback(
    (jobId: string, rating: number, comment?: string) => {
      if (remoteContext()) {
        runRemote(async (client, id) => {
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
        return;
      }
      setState((prev) => ({
        ...prev,
        mine: prev.mine.map((job) =>
          job.id === jobId ? { ...job, review: { rating, comment } } : job,
        ),
      }));
    },
    [remoteContext, runRemote],
  );

  const topup = useCallback(
    (amount: number) => {
      if (remoteContext()) {
        toast.info("Top up belum tersedia. Siapsuruh v3.1 memakai pembayaran saat tugas diambil.");
        return;
      }
      setState((prev) => ({
        ...prev,
        balance: prev.balance + amount,
        ledger: [
          {
            id: uid("ledger"),
            title: "Top up demo",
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
    },
    [remoteContext],
  );

  const redeem = useCallback(
    (points: number) => {
      if (remoteContext()) {
        runRemote((client) => redeemPoints(client, points));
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
    },
    [remoteContext, runRemote],
  );

  const markRead = useCallback(
    (id: string) => {
      if (remoteContext()) {
        runRemote((client, userId) => markNotificationRead(client, userId, id));
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((item) =>
          item.id === id ? { ...item, read: true } : item,
        ),
      }));
    },
    [remoteContext, runRemote],
  );

  const markAllRead = useCallback(() => {
    if (remoteContext()) {
      runRemote((client, userId) => markAllNotificationsRead(client, userId));
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((item) => ({ ...item, read: true })),
    }));
  }, [remoteContext, runRemote]);

  const resetDemo = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    setState(seedState);
  }, []);

  const getJob = useCallback((id: string) => findJob(state, id), [state]);
  const getChatMessages = useCallback((id: string) => getChat(state, id), [state]);

  const unread = useMemo(
    () => state.notifications.filter((item) => !item.read).length,
    [state.notifications],
  );

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      hydrated,
      unread,
      refresh,
      analyze,
      setDraftText,
      setDraftPhotos,
      setDraftPayment,
      clearDraft,
      publishJob,
      claimJob,
      makeOffer,
      sendMessage,
      checkIn,
      toggleChecklist,
      uploadProof,
      submitProof,
      confirmJob,
      cancelJob,
      openDispute,
      submitReview,
      topup,
      redeem,
      markRead,
      markAllRead,
      resetDemo,
      getJob,
      getChatMessages,
    }),
    [
      state,
      hydrated,
      unread,
      refresh,
      analyze,
      setDraftText,
      setDraftPhotos,
      setDraftPayment,
      clearDraft,
      publishJob,
      claimJob,
      makeOffer,
      sendMessage,
      checkIn,
      toggleChecklist,
      uploadProof,
      submitProof,
      confirmJob,
      cancelJob,
      openDispute,
      submitReview,
      topup,
      redeem,
      markRead,
      markAllRead,
      resetDemo,
      getJob,
      getChatMessages,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo harus dipakai di dalam DemoProvider.");
  return context;
}
