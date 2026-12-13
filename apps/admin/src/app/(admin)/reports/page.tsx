import { Badge, Card, Icon } from "@siapsuruh/ui";
import { AdminReportId, AdminReviewCursor, AdminUpdateReportInput } from "@siapsuruh/validators";
import Link from "next/link";
import { AdminQueueRealtimeRefresh } from "@/components/admin-queue-realtime-refresh";
import { AdminReportForm } from "@/components/admin-report-form";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const PAGE_SIZE = 25;

type ReportsPageProps = {
  searchParams: Promise<{
    cursorAt?: string;
    cursorId?: string;
    report?: string;
    source?: string;
    updated?: string;
  }>;
};

type ReportSource = "report" | "job_report";

type QueueReport = {
  id: string;
  source: ReportSource;
  reporterId: string;
  targetType: "job" | "user" | "message";
  targetId: string;
  reason: string;
  detail: string | null;
  status: string;
  createdAt: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function reportStatusLabel(status: string) {
  switch (status) {
    case "open":
      return "Terbuka";
    case "reviewing":
      return "Sedang ditinjau";
    case "actioned":
      return "Ditindaklanjuti";
    case "resolved":
      return "Selesai";
    case "dismissed":
      return "Ditutup";
    default:
      return status;
  }
}

function PageError({ message }: { message: string }) {
  return (
    <Card className="card--pad mt-20" role="alert">
      <div className="row gap-8">
        <Icon name="warning" />
        <p className="small">{message}</p>
      </div>
    </Card>
  );
}

function selectedReportHref(report: QueueReport, cursor: { createdAt: string; id: string } | null) {
  const params = new URLSearchParams({ report: report.id, source: report.source });
  if (cursor) {
    params.set("cursorAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  return `/reports?${params.toString()}`;
}

function updatedNotice(value?: string) {
  if (!value) return null;
  const [source, status] = value.split("-");
  const parsed = AdminUpdateReportInput.safeParse({
    source,
    reportId: "00000000-0000-4000-8000-000000000000",
    status,
  });
  if (!parsed.success) return null;
  return `Status laporan diperbarui menjadi “${reportStatusLabel(parsed.data.status)}”.`;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const params = await searchParams;
  const hasCursor = params.cursorAt !== undefined || params.cursorId !== undefined;
  const parsedCursor = AdminReviewCursor.safeParse({
    createdAt: params.cursorAt,
    id: params.cursorId,
  });
  if (hasCursor && !parsedCursor.success) {
    return (
      <>
        <h1 className="admin-title">Laporan</h1>
        <PageError message="Penanda halaman antrean tidak valid." />
      </>
    );
  }

  const hasSelectedReport = params.report !== undefined || params.source !== undefined;
  const selectedSource =
    params.source === "report" || params.source === "job_report" ? params.source : null;
  if (hasSelectedReport && (!selectedSource || !AdminReportId.safeParse(params.report).success)) {
    return (
      <>
        <h1 className="admin-title">Laporan</h1>
        <PageError message="Laporan yang dipilih tidak valid." />
      </>
    );
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Laporan</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  const cursorFilter = parsedCursor.success && hasCursor ? parsedCursor.data : null;
  let reportsQuery = supabase
    .from("reports")
    .select("id, reporter_id, target_type, target_id, reason, detail, status, created_at")
    .in("status", ["open", "reviewing"])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  let jobReportsQuery = supabase
    .from("job_reports")
    .select("id, job_id, reporter_id, reason, note, status, created_at")
    .in("status", ["open", "reviewing"])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  if (cursorFilter) {
    const filter = `created_at.lt.${cursorFilter.createdAt},and(created_at.eq.${cursorFilter.createdAt},id.lt.${cursorFilter.id})`;
    reportsQuery = reportsQuery.or(filter);
    jobReportsQuery = jobReportsQuery.or(filter);
  }

  const [reportsResult, jobReportsResult] = await Promise.all([reportsQuery, jobReportsQuery]);
  if (reportsResult.error || jobReportsResult.error) {
    return (
      <>
        <h1 className="admin-title">Laporan</h1>
        <PageError
          message={`Antrean laporan gagal dimuat: ${reportsResult.error?.message ?? jobReportsResult.error?.message}`}
        />
      </>
    );
  }

  const rows: QueueReport[] = [
    ...reportsResult.data.map((report) => ({
      id: report.id,
      source: "report" as const,
      reporterId: report.reporter_id,
      targetType: report.target_type,
      targetId: report.target_id,
      reason: report.reason,
      detail: report.detail,
      status: report.status,
      createdAt: report.created_at,
    })),
    ...jobReportsResult.data.map((report) => ({
      id: report.id,
      source: "job_report" as const,
      reporterId: report.reporter_id,
      targetType: "job" as const,
      targetId: report.job_id,
      reason: report.reason,
      detail: report.note,
      status: report.status,
      createdAt: report.created_at,
    })),
  ].sort((a, b) => {
    const timeDifference = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (timeDifference !== 0) return timeDifference;
    if (a.id === b.id) return a.source === b.source ? 0 : a.source === "report" ? -1 : 1;
    return a.id < b.id ? 1 : -1;
  });

  const hasMore = rows.length > PAGE_SIZE;
  const reports = rows.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? reports[reports.length - 1] : null;
  const cursor = cursorFilter;

  let selectedReport =
    selectedSource && params.report
      ? (reports.find(
          (report) => report.id === params.report && report.source === selectedSource,
        ) ?? null)
      : (reports[0] ?? null);

  if (selectedSource && params.report && !selectedReport) {
    if (selectedSource === "report") {
      const { data, error } = await supabase
        .from("reports")
        .select("id, reporter_id, target_type, target_id, reason, detail, status, created_at")
        .eq("id", params.report)
        .in("status", ["open", "reviewing"])
        .maybeSingle();
      if (error) {
        return (
          <>
            <h1 className="admin-title">Laporan</h1>
            <PageError message={`Detail laporan gagal dimuat: ${error.message}`} />
          </>
        );
      }
      if (data) {
        selectedReport = {
          id: data.id,
          source: "report",
          reporterId: data.reporter_id,
          targetType: data.target_type,
          targetId: data.target_id,
          reason: data.reason,
          detail: data.detail,
          status: data.status,
          createdAt: data.created_at,
        };
      }
    } else {
      const { data, error } = await supabase
        .from("job_reports")
        .select("id, job_id, reporter_id, reason, note, status, created_at")
        .eq("id", params.report)
        .in("status", ["open", "reviewing"])
        .maybeSingle();
      if (error) {
        return (
          <>
            <h1 className="admin-title">Laporan</h1>
            <PageError message={`Detail laporan gagal dimuat: ${error.message}`} />
          </>
        );
      }
      if (data) {
        selectedReport = {
          id: data.id,
          source: "job_report",
          reporterId: data.reporter_id,
          targetType: "job",
          targetId: data.job_id,
          reason: data.reason,
          detail: data.note,
          status: data.status,
          createdAt: data.created_at,
        };
      }
    }
  }

  if (hasSelectedReport && !selectedReport) {
    return (
      <>
        <h1 className="admin-title">Laporan</h1>
        <PageError message="Laporan tidak ditemukan atau sudah ditutup." />
      </>
    );
  }

  let targetJob: { id: string; title: string; status: string } | null = null;
  let targetUser: { id: string; full_name: string } | null = null;
  let targetMessage: { id: string; body: string | null; job_id: string } | null = null;
  if (selectedReport?.targetType === "job") {
    const { data, error } = await supabase
      .from("micro_jobs")
      .select("id, title, status")
      .eq("id", selectedReport.targetId)
      .maybeSingle();
    if (error) {
      return (
        <>
          <h1 className="admin-title">Laporan</h1>
          <PageError message={`Tugas terkait laporan gagal dimuat: ${error.message}`} />
        </>
      );
    }
    targetJob = data;
  } else if (selectedReport?.targetType === "user") {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("id, full_name")
      .eq("id", selectedReport.targetId)
      .maybeSingle();
    if (error) {
      return (
        <>
          <h1 className="admin-title">Laporan</h1>
          <PageError message={`Pengguna terkait laporan gagal dimuat: ${error.message}`} />
        </>
      );
    }
    targetUser = data;
  } else if (selectedReport?.targetType === "message") {
    const { data, error } = await supabase
      .from("job_messages")
      .select("id, body, job_id")
      .eq("id", selectedReport.targetId)
      .maybeSingle();
    if (error) {
      return (
        <>
          <h1 className="admin-title">Laporan</h1>
          <PageError message={`Pesan terkait laporan gagal dimuat: ${error.message}`} />
        </>
      );
    }
    targetMessage = data;
  }

  const notice = updatedNotice(params.updated);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");

  return (
    <>
      <AdminQueueRealtimeRefresh queue="reports" />
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Laporan</h1>
          <p className="admin-sub">Tinjau laporan umum dan laporan keselamatan tugas.</p>
        </div>
        <Badge variant="warning" icon="warning">
          {reports.length} laporan di halaman ini
        </Badge>
      </div>

      {notice ? (
        <div className="card card--subtle card--pad mt-16" role="status">
          {notice}
        </div>
      ) : null}

      {reports.length === 0 && !selectedReport ? (
        <Card className="card--pad mt-20">
          <div className="empty">
            <div className="empty-icon">
              <Icon name="check-circle" />
            </div>
            <h2>Tidak ada laporan terbuka</h2>
            <p>Semua laporan sudah ditinjau.</p>
          </div>
        </Card>
      ) : (
        <div className="grid-2 mt-20">
          <section className="card" id="reports">
            <div className="card--pad">
              <h2 style={{ fontSize: 16 }}>Antrean Laporan</h2>
              <p className="tiny">Laporan terbuka dan yang sedang ditinjau.</p>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Target / alasan</th>
                    <th>Status</th>
                    <th>Dilaporkan</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <tr key={`${report.source}:${report.id}`}>
                      <td>
                        <Link
                          className="t-title"
                          href={selectedReportHref(report, cursor)}
                          aria-current={
                            report.id === selectedReport?.id &&
                            report.source === selectedReport.source
                              ? "true"
                              : undefined
                          }
                        >
                          {report.source === "job_report" ? "Keselamatan tugas" : report.targetType}
                        </Link>
                        <div className="t-sub">{report.reason}</div>
                      </td>
                      <td className="small">{reportStatusLabel(report.status)}</td>
                      <td className="tiny">{formatDate(report.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {nextCursor ? (
              <div className="card--pad">
                <Link
                  className="btn btn--outline btn--sm"
                  href={`/reports?${new URLSearchParams({
                    cursorAt: nextCursor.createdAt,
                    cursorId: nextCursor.id,
                  }).toString()}`}
                >
                  Laporan berikutnya
                </Link>
              </div>
            ) : null}
          </section>

          {selectedReport ? (
            <aside className="stack-lg" id="report-detail">
              <Card className="card--pad admin-detail">
                <div className="row--between">
                  <h2 style={{ fontSize: 16 }}>Detail Laporan</h2>
                  <Badge variant="warning">{reportStatusLabel(selectedReport.status)}</Badge>
                </div>
                <dl className="stack-sm small mt-12">
                  <div className="row--between">
                    <dt>Jenis laporan</dt>
                    <dd>
                      {selectedReport.source === "job_report"
                        ? "Keselamatan tugas"
                        : "Laporan umum"}
                    </dd>
                  </div>
                  <div className="row--between">
                    <dt>Pelapor</dt>
                    <dd>{selectedReport.reporterId}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Waktu laporan</dt>
                    <dd>{formatDate(selectedReport.createdAt)}</dd>
                  </div>
                </dl>
                <div className="field mt-12">
                  <span className="label">Alasan</span>
                  <div className="card card--subtle card--pad small">{selectedReport.reason}</div>
                </div>
                {selectedReport.detail ? (
                  <div className="field mt-12">
                    <span className="label">Keterangan</span>
                    <div className="card card--subtle card--pad small">{selectedReport.detail}</div>
                  </div>
                ) : null}
                <div className="field mt-12">
                  <span className="label">Target laporan</span>
                  {targetJob ? (
                    <div className="card card--subtle card--pad small">
                      <div className="strong">{targetJob.title}</div>
                      <div className="tiny">Status tugas: {targetJob.status}</div>
                      {appUrl ? (
                        <a
                          href={`${appUrl}/tugas/${targetJob.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Buka tugas di aplikasi
                        </a>
                      ) : null}
                      <div className="tiny mt-4">ID: {targetJob.id}</div>
                    </div>
                  ) : targetUser ? (
                    <div className="card card--subtle card--pad small">
                      <div className="strong">{targetUser.full_name}</div>
                      <div className="tiny">ID pengguna: {targetUser.id}</div>
                    </div>
                  ) : targetMessage ? (
                    <div className="card card--subtle card--pad small">
                      <p>{targetMessage.body ?? "Pesan ini tidak berisi teks."}</p>
                      <div className="tiny mt-4">ID pesan: {targetMessage.id}</div>
                      <div className="tiny">ID tugas terkait: {targetMessage.job_id}</div>
                      {appUrl ? (
                        <a
                          href={`${appUrl}/tugas/${targetMessage.job_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Buka tugas terkait
                        </a>
                      ) : null}
                    </div>
                  ) : (
                    <div className="card card--subtle card--pad small">
                      Target tidak ditemukan. ID: {selectedReport.targetId}
                    </div>
                  )}
                </div>
                <AdminReportForm
                  reportId={selectedReport.id}
                  source={selectedReport.source}
                  currentStatus={selectedReport.status}
                />
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </>
  );
}
