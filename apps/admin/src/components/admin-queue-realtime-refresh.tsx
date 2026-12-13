"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getAdminBrowserSupabase } from "@/lib/supabase/browser";

type AdminQueue = "review" | "disputes" | "reports";
type RealtimeState = "connecting" | "live" | "unavailable";

export function AdminQueueRealtimeRefresh({ queue }: { queue: AdminQueue }) {
  const router = useRouter();
  const [state, setState] = useState<RealtimeState>("connecting");

  useEffect(() => {
    const supabase = getAdminBrowserSupabase();
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;
    const refresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (active) router.refresh();
      }, 250);
    };

    let channel = supabase.channel(`admin-queue:${queue}`);
    if (queue === "review") {
      channel = channel.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "micro_jobs",
          filter: "status=eq.needs_review",
        },
        refresh,
      );
    } else if (queue === "disputes") {
      channel = channel.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "disputes" },
        refresh,
      );
    } else {
      channel = channel
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "reports",
            filter: "status=in.(open,reviewing)",
          },
          refresh,
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "job_reports",
            filter: "status=in.(open,reviewing)",
          },
          refresh,
        );
    }

    channel.subscribe((status) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        setState("live");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setState("unavailable");
      }
    });

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [queue, router]);

  if (state === "live") {
    return (
      <p className="tiny mt-8" role="status">
        Pembaruan antrean langsung aktif.
      </p>
    );
  }
  if (state === "unavailable") {
    return (
      <div className="row gap-8 mt-8" role="status">
        <p className="tiny">Realtime tidak tersedia. Perbarui antrean secara manual.</p>
        <button className="btn btn--outline btn--sm" type="button" onClick={() => router.refresh()}>
          Muat ulang
        </button>
      </div>
    );
  }
  return (
    <p className="tiny mt-8" role="status">
      Menghubungkan pembaruan antrean…
    </p>
  );
}
