"use client";

import { AppShell } from "@siapsuruh/ui";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { formatRupiah } from "@/lib/demo-data";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { useDemo } from "./demo-provider";

export function WebShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, unread } = useDemo();
  const taskCount = state.mine.filter(
    (job) => job.status !== "completed" && job.status !== "cancelled",
  ).length;

  const taskFlow = /^\/tugas\/(?!baru(?:\/|$))/.test(pathname);
  const preview = pathname === "/tugas/baru/pratinjau";
  const noBottom = taskFlow || preview;
  const hasBottomBar = preview || taskFlow;

  async function signOut() {
    const supabase = getBrowserSupabase();
    if (supabase) {
      await supabase.auth.signOut();
      toast.success("Kamu sudah keluar.");
    }
    router.replace("/masuk");
    router.refresh();
  }

  return (
    <AppShell
      className={hasBottomBar ? "has-bottom-bar" : undefined}
      user={{
        name: state.profile.name,
        meta: `${state.profile.level} · ${state.profile.area ? state.profile.area.split(",")[0] : "Belum diatur"}`,
        initials: state.profile.initials,
        avatarUrl: state.profile.avatarUrl,
      }}
      balance={formatRupiah(state.balance)}
      points={state.points}
      unread={unread}
      taskCount={taskCount}
      noBottom={noBottom}
      onSignOut={signOut}
    >
      {children}
    </AppShell>
  );
}
