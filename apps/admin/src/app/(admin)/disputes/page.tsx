import { Badge, Card, Icon } from "@siapsuruh/ui";
import { AdminDisputeId, AdminReviewCursor } from "@siapsuruh/validators";
import Link from "next/link";
import { AdminDisputeForm } from "@/components/admin-dispute-form";
import { AdminQueueRealtimeRefresh } from "@/components/admin-queue-realtime-refresh";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const PAGE_SIZE = 25;
const SIGNED_URL_TTL_SECONDS = 600;

type DisputesPageProps = {
  searchParams: Promise<{
    cursorAt?: string;
    cursorId?: string;
    dispute?: string;
    resolved?: string;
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

function selectedDisputeHref(disputeId: string, cursor: { createdAt: string; id: string } | null) {
  const params = new URLSearchParams({ dispute: disputeId });
  if (cursor) {
    params.set("cursorAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  return `/disputes?${params.toString()}`;
}

function ResolutionNotice({ resolution }: { resolution?: string }) {
  if (!resolution || !["release", "refund", "split"].includes(resolution)) return null;

  const message =
    resolution === "refund"
      ? "Escrow berhasil dikembalikan kepada peminta."
      : resolution === "split"
        ? "Escrow berhasil dibagi sesuai keputusan."
        : "Escrow berhasil dilepas kepada pengerja.";

  return (
    <div className="card card--subtle card--pad mt-16" role="status">
      {message}
    </div>
  );
}

export default async function DisputesPage({ searchParams }: DisputesPageProps) {
  const params = await searchParams;
  const hasCursor = params.cursorAt !== undefined || params.cursorId !== undefined;
  const parsedCursor = AdminReviewCursor.safeParse({
    createdAt: params.cursorAt,
    id: params.cursorId,
  });

  if (hasCursor && !parsedCursor.success) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message="Penanda halaman antrean tidak valid." />
      </>
    );
  }

  const parsedDisputeId = params.dispute ? AdminDisputeId.safeParse(params.dispute) : null;
  if (parsedDisputeId && !parsedDisputeId.success) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message="ID sengketa yang dipilih tidak valid." />
      </>
    );
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  let queueQuery = supabase
    .from("disputes")
    .select("id, job_id, reason, created_at")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  if (hasCursor && parsedCursor.success) {
    const cursor = parsedCursor.data;
    queueQuery = queueQuery.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data: queue, error: queueError } = await queueQuery;
  if (queueError) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message={`Antrean sengketa gagal dimuat: ${queueError.message}`} />
      </>
    );
  }

  const hasMore = queue.length > PAGE_SIZE;
  const disputes = queue.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? disputes[disputes.length - 1] : null;
  const cursor = hasCursor && parsedCursor.success ? parsedCursor.data : null;
  const selectedId = parsedDisputeId?.success ? parsedDisputeId.data : disputes[0]?.id;

  let selectedDispute = selectedId
    ? (disputes.find((dispute) => dispute.id === selectedId) ?? null)
    : null;
  if (selectedId && !selectedDispute) {
    const { data, error } = await supabase
      .from("disputes")
      .select("id, job_id, reason, created_at")
      .eq("id", selectedId)
      .is("resolved_at", null)
      .maybeSingle();

    if (error) {
      return (
        <>
          <h1 className="admin-title">Sengketa</h1>
          <PageError message={`Detail sengketa gagal dimuat: ${error.message}`} />
        </>
      );
    }
    selectedDispute = data;
  }

  if (params.dispute && !selectedDispute) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message="Sengketa tidak ditemukan atau sudah diselesaikan." />
      </>
    );
  }

  const jobIds = Array.from(
    new Set([
      ...disputes.map((dispute) => dispute.job_id),
      ...(selectedDispute ? [selectedDispute.job_id] : []),
    ]),
  );
  const { data: jobs, error: jobsError } =
    jobIds.length > 0
      ? await supabase
          .from("micro_jobs")
          .select(
            "id, title, status, category, job_mode, area_label, requester_id, solver_id, price_idr, agreed_price_idr",
          )
          .in("id", jobIds)
      : { data: [], error: null };

  if (jobsError) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message={`Detail tugas sengketa gagal dimuat: ${jobsError.message}`} />
      </>
    );
  }
  const jobsById = new Map(jobs.map((job) => [job.id, job]));

  let proofs: {
    id: string;
    kind: string;
    file_name: string | null;
    storage_path: string | null;
    created_at: string;
    signedUrl: string | null;
  }[] = [];

  if (selectedDispute) {
    const { data: proofRows, error: proofError } = await supabase
      .from("job_proofs")
      .select("id, kind, file_name, storage_path, created_at")
      .eq("job_id", selectedDispute.job_id)
      .in("kind", ["photo", "file"])
      .order("created_at", { ascending: false });

    if (proofError) {
      return (
        <>
          <h1 className="admin-title">Sengketa</h1>
          <PageError message={`Bukti tugas gagal dimuat: ${proofError.message}`} />
        </>
      );
    }

    const isExternalUrl = (path: string) => /^https?:\/\//i.test(path);
    const paths = Array.from(
      new Set(
        proofRows
          .map((proof) => proof.storage_path)
          .filter((path): path is string => Boolean(path) && !isExternalUrl(path)),
      ),
    );
    const signedUrlByPath = new Map<string, string>();
    if (paths.length > 0) {
      const { data: signedUrls, error: signedUrlError } = await supabase.storage
        .from("proofs")
        .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

      if (signedUrlError) {
        return (
          <>
            <h1 className="admin-title">Sengketa</h1>
            <PageError message={`Tautan bukti gagal dibuat: ${signedUrlError.message}`} />
          </>
        );
      }

      for (const signedUrl of signedUrls ?? []) {
        if (signedUrl.path && signedUrl.signedUrl) {
          signedUrlByPath.set(signedUrl.path, signedUrl.signedUrl);
        }
      }
    }

    proofs = proofRows.map((proof) => {
      const storagePath = proof.storage_path;
      return {
        ...proof,
        signedUrl: storagePath
          ? isExternalUrl(storagePath)
            ? storagePath
            : (signedUrlByPath.get(storagePath) ?? null)
          : null,
      };
    });
  }

  const selectedJob = selectedDispute ? jobsById.get(selectedDispute.job_id) : null;
  if (selectedDispute && !selectedJob) {
    return (
      <>
        <h1 className="admin-title">Sengketa</h1>
        <PageError message="Tugas terkait sengketa tidak ditemukan." />
      </>
    );
  }

  return (
    <>
      <AdminQueueRealtimeRefresh queue="disputes" />
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Sengketa</h1>
          <p className="admin-sub">Periksa bukti dan putuskan penyelesaian escrow.</p>
        </div>
        <Badge variant="warning" icon="gavel">
          {disputes.length} sengketa di halaman ini
        </Badge>
      </div>

      <ResolutionNotice resolution={params.resolved} />

      {disputes.length === 0 ? (
        <Card className="card--pad mt-20">
          <div className="empty">
            <div className="empty-icon">
              <Icon name="check-circle" />
            </div>
            <h2>Tidak ada sengketa terbuka</h2>
            <p>Antrean sengketa saat ini kosong.</p>
          </div>
        </Card>
      ) : (
        <div className="grid-2 mt-20">
          <section className="card" id="disputes">
            <div className="card--pad">
              <h2 style={{ fontSize: 16 }}>Antrean Sengketa</h2>
              <p className="tiny">Menampilkan sengketa yang belum diselesaikan.</p>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Tugas</th>
                    <th>Nilai escrow</th>
                    <th>Dibuka</th>
                  </tr>
                </thead>
                <tbody>
                  {disputes.map((dispute) => {
                    const job = jobsById.get(dispute.job_id);
                    return (
                      <tr key={dispute.id}>
                        <td>
                          <Link
                            className="t-title"
                            href={selectedDisputeHref(dispute.id, cursor)}
                            aria-current={dispute.id === selectedId ? "true" : undefined}
                          >
                            {job?.title ?? "Tugas tidak ditemukan"}
                          </Link>
                          <div className="t-sub">{dispute.reason}</div>
                        </td>
                        <td className="small">
                          {job ? formatIdr(job.agreed_price_idr ?? job.price_idr) : "—"}
                        </td>
                        <td className="tiny">{formatDate(dispute.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {nextCursor ? (
              <div className="card--pad">
                <Link
                  className="btn btn--outline btn--sm"
                  href={`/disputes?${new URLSearchParams({
                    cursorAt: nextCursor.created_at,
                    cursorId: nextCursor.id,
                  }).toString()}`}
                >
                  Sengketa berikutnya
                </Link>
              </div>
            ) : null}
          </section>

          {selectedDispute && selectedJob ? (
            <aside className="stack-lg" id="dispute-detail">
              <Card className="card--pad admin-detail">
                <div className="row--between">
                  <h2 style={{ fontSize: 16 }}>Detail Sengketa</h2>
                  <Badge variant="danger">{selectedJob.status}</Badge>
                </div>
                <div className="field mt-12">
                  <span className="label">Alasan sengketa</span>
                  <div className="card card--subtle card--pad small">{selectedDispute.reason}</div>
                </div>
                <div className="field mt-12">
                  <span className="label">Tugas dan pihak terkait</span>
                  <div className="small strong">{selectedJob.title}</div>
                  <div className="tiny mt-4">
                    {selectedJob.category} • {selectedJob.job_mode}
                    {selectedJob.area_label ? ` • ${selectedJob.area_label}` : ""}
                  </div>
                  <dl className="stack-sm tiny mt-8">
                    <div className="row--between">
                      <dt>Peminta</dt>
                      <dd>{selectedJob.requester_id}</dd>
                    </div>
                    <div className="row--between">
                      <dt>Pengerja</dt>
                      <dd>{selectedJob.solver_id ?? "Belum ditentukan"}</dd>
                    </div>
                    <div className="row--between">
                      <dt>Nilai escrow</dt>
                      <dd>{formatIdr(selectedJob.agreed_price_idr ?? selectedJob.price_idr)}</dd>
                    </div>
                    <div className="row--between">
                      <dt>Sengketa dibuka</dt>
                      <dd>{formatDate(selectedDispute.created_at)}</dd>
                    </div>
                  </dl>
                </div>
                <div className="field mt-12">
                  <span className="label">Bukti tugas</span>
                  {proofs.length > 0 ? (
                    <ul className="stack-sm small">
                      {proofs.map((proof) => (
                        <li className="row--between" key={proof.id}>
                          <span>
                            {proof.file_name ?? `Bukti ${proof.kind}`} ·{" "}
                            {formatDate(proof.created_at)}
                          </span>
                          {proof.signedUrl ? (
                            <a href={proof.signedUrl} target="_blank" rel="noopener noreferrer">
                              Lihat bukti
                            </a>
                          ) : (
                            <span role="alert">Tautan bukti tidak tersedia.</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="tiny">Belum ada bukti foto atau file.</p>
                  )}
                </div>
                <AdminDisputeForm disputeId={selectedDispute.id} />
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </>
  );
}
