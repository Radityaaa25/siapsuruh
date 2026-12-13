import { Badge, Card, Icon } from "@siapsuruh/ui";
import { AdminReviewCursor } from "@siapsuruh/validators";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminQueueRealtimeRefresh } from "@/components/admin-queue-realtime-refresh";
import { AdminReviewForm } from "@/components/admin-review-form";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const PAGE_SIZE = 25;

type ReviewPageProps = {
  searchParams: Promise<{
    cursorAt?: string;
    cursorId?: string;
    job?: string;
    review?: string;
  }>;
};

function formatIdr(value: string | number) {
  return `Rp${BigInt(value).toLocaleString("id-ID")}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function selectedJobHref(jobId: string, cursor: { createdAt: string; id: string } | null) {
  const params = new URLSearchParams({ job: jobId });
  if (cursor) {
    params.set("cursorAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  return `/?${params.toString()}`;
}

function ReviewNotice({ status }: { status?: string }) {
  if (status !== "approved" && status !== "rejected") return null;

  return (
    <div className="card card--subtle card--pad mt-16" role="status">
      Tugas berhasil {status === "approved" ? "disetujui" : "ditolak"} dan antrean diperbarui.
    </div>
  );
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

export default async function AdminPage({ searchParams }: ReviewPageProps) {
  const params = await searchParams;
  const hasCursor = params.cursorAt !== undefined || params.cursorId !== undefined;
  const parsedCursor = AdminReviewCursor.safeParse({
    createdAt: params.cursorAt,
    id: params.cursorId,
  });

  if (hasCursor && !parsedCursor.success) {
    return (
      <>
        <h1 className="admin-title">Review &amp; Moderasi</h1>
        <PageError message="Penanda halaman antrean tidak valid. Kembali ke antrean terbaru." />
      </>
    );
  }

  if (
    params.job &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.job)
  ) {
    return (
      <>
        <h1 className="admin-title">Review &amp; Moderasi</h1>
        <PageError message="ID tugas yang dipilih tidak valid." />
      </>
    );
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Review &amp; Moderasi</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  let queueQuery = supabase
    .from("micro_jobs")
    .select("id, title, category, job_mode, area_label, price_idr, created_at")
    .eq("status", "needs_review")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  if (hasCursor && parsedCursor.success) {
    const cursor = parsedCursor.data;
    queueQuery = queueQuery.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const [queueResult, dashboardResult] = await Promise.all([
    queueQuery,
    supabase.rpc("admin_dashboard_stats"),
  ]);
  const { data: queue, error: queueError } = queueResult;
  if (queueError) {
    return (
      <>
        <h1 className="admin-title">Review &amp; Moderasi</h1>
        <PageError message={`Antrean review gagal dimuat: ${queueError.message}`} />
      </>
    );
  }

  const dashboardStats = dashboardResult.data?.[0] ?? null;
  const dashboardError = dashboardResult.error
    ? `Statistik dashboard gagal dimuat: ${dashboardResult.error.message}`
    : dashboardStats
      ? null
      : "Statistik dashboard tidak tersedia.";

  const hasMore = queue.length > PAGE_SIZE;
  const jobs = queue.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? jobs[jobs.length - 1] : null;
  const cursor = hasCursor && parsedCursor.success ? parsedCursor.data : null;

  const selectedId = params.job ?? jobs[0]?.id ?? null;
  let selectedJob = null;
  let aiAudit = null;

  if (selectedId) {
    const { data, error } = await supabase
      .from("micro_jobs")
      .select(
        "id, title, raw_description, category, job_mode, area_label, price_idr, ai_checklist, created_at, admin_review_reason",
      )
      .eq("id", selectedId)
      .eq("status", "needs_review")
      .maybeSingle();

    if (error) {
      return (
        <>
          <h1 className="admin-title">Review &amp; Moderasi</h1>
          <PageError message={`Detail tugas gagal dimuat: ${error.message}`} />
        </>
      );
    }
    if (!data) redirect("/");
    selectedJob = data;

    const { data: audit, error: auditError } = await supabase
      .from("ai_audit_log")
      .select(
        "stage, decision, model, prompt_version, policy_version, injection_suspected, latency_ms, created_at",
      )
      .eq("job_id", selectedId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (auditError) {
      return (
        <>
          <h1 className="admin-title">Review &amp; Moderasi</h1>
          <PageError message={`Catatan AI gagal dimuat: ${auditError.message}`} />
        </>
      );
    }
    aiAudit = audit;
  }

  const notice =
    params.review === "approved" || params.review === "rejected" ? params.review : undefined;

  return (
    <>
      <AdminQueueRealtimeRefresh queue="review" />
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Review &amp; Moderasi</h1>
          <p className="admin-sub">Antrean tugas yang perlu diperiksa sebelum ditayangkan.</p>
        </div>
        <Badge variant="warning" icon="clock">
          {jobs.length} tugas di halaman ini
        </Badge>
      </div>

      <ReviewNotice status={notice} />

      {dashboardStats ? (
        <div className="grid-2--even mt-20">
          <Card className="card--pad">
            <div className="row--between">
              <span className="label">Menunggu review</span>
              <Icon name="edit-note" />
            </div>
            <div className="strong mt-8" style={{ fontSize: 24 }}>
              {dashboardStats.pending_review_jobs.toLocaleString("id-ID")}
            </div>
          </Card>
          <Card className="card--pad">
            <div className="row--between">
              <span className="label">Sengketa terbuka</span>
              <Icon name="gavel" />
            </div>
            <div className="strong mt-8" style={{ fontSize: 24 }}>
              {dashboardStats.open_disputes.toLocaleString("id-ID")}
            </div>
          </Card>
          <Card className="card--pad">
            <div className="row--between">
              <span className="label">Laporan hari ini (WIB)</span>
              <Icon name="bar-chart" />
            </div>
            <div className="strong mt-8" style={{ fontSize: 24 }}>
              {dashboardStats.reports_today.toLocaleString("id-ID")}
            </div>
          </Card>
          <Card className="card--pad">
            <div className="row--between">
              <span className="label">Ketidaksesuaian saldo</span>
              <Icon name="wallet" />
            </div>
            <div className="row gap-8 mt-8">
              <div className="strong" style={{ fontSize: 24 }}>
                {dashboardStats.wallet_mismatches.toLocaleString("id-ID")}
              </div>
              <Badge variant={dashboardStats.wallet_mismatches === 0 ? "success" : "danger"}>
                {dashboardStats.wallet_mismatches === 0 ? "Sehat" : "Perlu ditinjau"}
              </Badge>
            </div>
          </Card>
        </div>
      ) : (
        <PageError message={dashboardError ?? "Statistik dashboard tidak tersedia."} />
      )}

      {jobs.length === 0 ? (
        <Card className="card--pad mt-20">
          <div className="empty">
            <div className="empty-icon">
              <Icon name="check-circle" />
            </div>
            <h2>Antrean bersih</h2>
            <p>Tidak ada tugas yang menunggu review.</p>
          </div>
        </Card>
      ) : (
        <div className="grid-2 mt-20">
          <section className="card" id="review">
            <div className="card--pad row--between">
              <div>
                <h2 style={{ fontSize: 16 }}>Antrean Review</h2>
                <p className="tiny">Status database: needs_review</p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Tugas</th>
                    <th>Harga</th>
                    <th>Dibuat</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id}>
                      <td>
                        <Link
                          className="t-title"
                          href={selectedJobHref(job.id, cursor)}
                          aria-current={job.id === selectedId ? "true" : undefined}
                        >
                          {job.title}
                        </Link>
                        <div className="t-sub">
                          {job.job_mode === "offline" ? "Offline" : "Online"}
                          {job.area_label ? ` • ${job.area_label}` : ""}
                        </div>
                      </td>
                      <td className="small">{formatIdr(job.price_idr)}</td>
                      <td className="tiny">{formatDate(job.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {nextCursor ? (
              <div className="card--pad">
                <Link
                  className="btn btn--outline btn--sm"
                  href={`/?${new URLSearchParams({
                    cursorAt: nextCursor.created_at,
                    cursorId: nextCursor.id,
                  }).toString()}`}
                >
                  Tugas berikutnya
                </Link>
              </div>
            ) : null}
          </section>

          {selectedJob ? (
            <aside className="stack-lg" id="review-detail">
              <Card className="card--pad admin-detail">
                <div className="row--between">
                  <h2 style={{ fontSize: 16 }}>Detail Pemeriksaan</h2>
                  <Badge variant="warning">needs_review</Badge>
                </div>
                <div className="field mt-12">
                  <span className="label">Deskripsi asli peminta</span>
                  <div className="card card--subtle card--pad small">
                    {selectedJob.raw_description}
                  </div>
                </div>
                <div className="field mt-12">
                  <span className="label">Rangkuman tugas</span>
                  <div className="small strong">{selectedJob.title}</div>
                  <div className="tiny mt-4">
                    {selectedJob.category} • {selectedJob.job_mode}
                    {selectedJob.area_label ? ` • ${selectedJob.area_label}` : ""}
                  </div>
                </div>
                <div className="field mt-12">
                  <span className="label">Checklist dari AI</span>
                  <pre className="card card--subtle card--pad tiny">
                    {JSON.stringify(selectedJob.ai_checklist, null, 2)}
                  </pre>
                </div>
                <div className="field mt-12">
                  <span className="label">Log pemeriksaan AI terbaru</span>
                  {aiAudit ? (
                    <dl className="stack-sm small">
                      <div className="row--between">
                        <dt>Stage / keputusan</dt>
                        <dd>
                          {aiAudit.stage} / {aiAudit.decision}
                        </dd>
                      </div>
                      <div className="row--between">
                        <dt>Model</dt>
                        <dd>{aiAudit.model}</dd>
                      </div>
                      <div className="row--between">
                        <dt>Policy</dt>
                        <dd>{aiAudit.policy_version}</dd>
                      </div>
                      <div className="row--between">
                        <dt>Prompt</dt>
                        <dd>{aiAudit.prompt_version}</dd>
                      </div>
                      <div className="row--between">
                        <dt>Injection terdeteksi</dt>
                        <dd>{aiAudit.injection_suspected ? "Ya" : "Tidak"}</dd>
                      </div>
                      <div className="row--between">
                        <dt>Latency</dt>
                        <dd>{aiAudit.latency_ms ?? "—"} ms</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="tiny">Belum ada catatan pemeriksaan AI.</p>
                  )}
                </div>
                <div className="row--between small mt-12">
                  <span>Harga peminta</span>
                  <strong>{formatIdr(selectedJob.price_idr)}</strong>
                </div>
                <AdminReviewForm jobId={selectedJob.id} />
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </>
  );
}
