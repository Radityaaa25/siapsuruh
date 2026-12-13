"use client";

import { Badge, Card, Icon } from "@siapsuruh/ui";
import { useEffect, useState } from "react";
import { useDemo } from "@/components/demo-provider";
import type { Job } from "@/lib/types";

/**
 * Reads a job from the shared state and, when missing (e.g. a deep link or a
 * hard refresh), fetches it once so sub-pages don't dead-end in production.
 */
export function useEnsureJob(id: string) {
  const { getJob, loadJob } = useDemo();
  const job = getJob(id);
  const [loading, setLoading] = useState(!job);

  useEffect(() => {
    if (job || !id) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    loadJob(id).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [job, id, loadJob]);

  return { job, loading };
}

export function JobPageLoading() {
  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <span className="topbar-title" style={{ fontSize: "1rem" }}>
            Memuat tugas…
          </span>
        </div>
        <Badge variant="outline" icon="refresh">
          Memuat
        </Badge>
      </div>
      <Card className="card--pad center">
        <div className="empty" style={{ padding: "28px 8px" }}>
          <div className="empty-icon">
            <Icon name="refresh" />
          </div>
          <p className="muted small">Mengambil data tugas terbaru…</p>
        </div>
      </Card>
    </>
  );
}

export type { Job };
