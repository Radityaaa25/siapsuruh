"use client";

import { Button, Icon } from "@siapsuruh/ui";
import { useActionState } from "react";
import { type AdminReportActionState, updateReportAction } from "@/app/actions";

const initialState: AdminReportActionState = { error: false, message: null };

type ReportSource = "report" | "job_report";
type ReportStatus = "open" | "reviewing" | "actioned" | "resolved" | "dismissed";

const statusLabels: Record<ReportStatus, string> = {
  open: "Terbuka",
  reviewing: "Sedang ditinjau",
  actioned: "Ditindaklanjuti",
  resolved: "Selesai",
  dismissed: "Ditutup tanpa tindakan",
};

export function AdminReportForm({
  reportId,
  source,
  currentStatus,
}: {
  reportId: string;
  source: ReportSource;
  currentStatus: string;
}) {
  const [state, formAction, pending] = useActionState(updateReportAction, initialState);
  const statuses: ReportStatus[] =
    source === "report"
      ? ["open", "reviewing", "actioned", "dismissed"]
      : ["open", "reviewing", "resolved", "dismissed"];

  return (
    <form action={formAction} className="col gap-10 mt-16">
      <input type="hidden" name="reportId" value={reportId} />
      <input type="hidden" name="source" value={source} />
      <fieldset className="row gap-8">
        <legend className="label">Ubah status laporan</legend>
        {statuses
          .filter((status) => status !== currentStatus)
          .map((status) => (
            <Button
              key={status}
              type="submit"
              name="status"
              value={status}
              variant={status === "dismissed" ? "outline" : "secondary"}
              disabled={pending}
            >
              <Icon name={status === "dismissed" ? "x" : "check"} />
              {pending ? "Menyimpan..." : statusLabels[status]}
            </Button>
          ))}
      </fieldset>
      {state.message ? (
        <p className="small" role={state.error ? "alert" : "status"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
