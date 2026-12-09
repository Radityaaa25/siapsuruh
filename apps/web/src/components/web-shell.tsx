"use client";

import { AppShell } from "@siapsuruh/ui";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { formatRupiah } from "@/lib/demo-data";
import { useDemo } from "./demo-provider";

export function WebShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { state, unread } = useDemo();

  const taskFlow = /^\/tugas\/(?!baru(?:\/|$))/.test(pathname);
  const preview = pathname === "/tugas/baru/pratinjau";
  const noBottom = taskFlow || preview;
  const hasBottomBar = preview || taskFlow;

  return (
    <AppShell
      className={hasBottomBar ? "has-bottom-bar" : undefined}
      user={{
        name: state.profile.name,
        meta: `${state.profile.level} · ${state.profile.area.split(",")[0]}`,
        initials: state.profile.initials,
      }}
      balance={formatRupiah(state.balance)}
      points={state.points}
      unread={unread}
      noBottom={noBottom}
    >
      {children}
    </AppShell>
  );
}
