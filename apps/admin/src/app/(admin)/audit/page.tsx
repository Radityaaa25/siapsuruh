import { Badge, Card, Icon } from "@siapsuruh/ui";
import { AdminAuditEntryId, AdminAuditFilters, AdminReviewCursor } from "@siapsuruh/validators";
import Link from "next/link";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const PAGE_SIZE = 25;

type AuditPageProps = {
  searchParams: Promise<{
    action?: string;
    adminId?: string;
    cursorAt?: string;
    cursorId?: string;
    entry?: string;
    from?: string;
    to?: string;
  }>;
};

type AuditEntry = {
  id: string;
  admin_id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function startOfUtcDay(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toISOString();
}

function startOfNextUtcDay(value: string) {
  return new Date(Date.parse(startOfUtcDay(value)) + 24 * 60 * 60 * 1000).toISOString();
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

function filterParams(filters: { action?: string; adminId?: string; from?: string; to?: string }) {
  const params = new URLSearchParams();
  if (filters.action) params.set("action", filters.action);
  if (filters.adminId) params.set("adminId", filters.adminId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return params;
}

function selectedEntryHref(
  entryId: string,
  filters: { action?: string; adminId?: string; from?: string; to?: string },
  cursor: { createdAt: string; id: string } | null,
) {
  const params = filterParams(filters);
  params.set("entry", entryId);
  if (cursor) {
    params.set("cursorAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  return `/audit?${params.toString()}`;
}

function nextPageHref(
  filters: { action?: string; adminId?: string; from?: string; to?: string },
  cursor: { created_at: string; id: string },
) {
  const params = filterParams(filters);
  params.set("cursorAt", cursor.created_at);
  params.set("cursorId", cursor.id);
  return `/audit?${params.toString()}`;
}

function JsonValue({ value }: { value: unknown }) {
  return (
    <pre
      className="card card--subtle card--pad small"
      style={{ maxHeight: 320, overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
    >
      <code>{JSON.stringify(value, null, 2) ?? "null"}</code>
    </pre>
  );
}

export default async function AuditPage({ searchParams }: AuditPageProps) {
  const params = await searchParams;
  const parsedFilters = AdminAuditFilters.safeParse({
    action: params.action || undefined,
    adminId: params.adminId || undefined,
    from: params.from || undefined,
    to: params.to || undefined,
  });
  if (!parsedFilters.success) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError
          message={parsedFilters.error.issues[0]?.message ?? "Filter audit tidak valid."}
        />
      </>
    );
  }
  const filters = parsedFilters.data;

  const hasCursor = params.cursorAt !== undefined || params.cursorId !== undefined;
  const parsedCursor = AdminReviewCursor.safeParse({
    createdAt: params.cursorAt,
    id: params.cursorId,
  });
  if (hasCursor && !parsedCursor.success) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message="Penanda halaman audit tidak valid." />
      </>
    );
  }

  const hasSelectedEntry = params.entry !== undefined;
  const parsedEntryId = hasSelectedEntry ? AdminAuditEntryId.safeParse(params.entry) : null;
  if (parsedEntryId && !parsedEntryId.success) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message="ID entri audit tidak valid." />
      </>
    );
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  let auditQuery = supabase
    .from("admin_audit_log")
    .select("id, admin_id, action, target_type, target_id, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (filters.action) auditQuery = auditQuery.eq("action", filters.action);
  if (filters.adminId) auditQuery = auditQuery.eq("admin_id", filters.adminId);
  if (filters.from) auditQuery = auditQuery.gte("created_at", startOfUtcDay(filters.from));
  if (filters.to) auditQuery = auditQuery.lt("created_at", startOfNextUtcDay(filters.to));
  if (hasCursor && parsedCursor.success) {
    const cursor = parsedCursor.data;
    auditQuery = auditQuery.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data: auditRows, error: auditError } = await auditQuery;
  if (auditError) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message={`Riwayat audit gagal dimuat: ${auditError.message}`} />
      </>
    );
  }

  const hasMore = auditRows.length > PAGE_SIZE;
  const entries = auditRows.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? entries[entries.length - 1] : null;
  const cursor = hasCursor && parsedCursor.success ? parsedCursor.data : null;
  let selectedEntry = parsedEntryId?.success
    ? (entries.find((entry) => entry.id === parsedEntryId.data) ?? null)
    : (entries[0] ?? null);

  if (parsedEntryId?.success && !selectedEntry) {
    const { data, error } = await supabase
      .from("admin_audit_log")
      .select("id, admin_id, action, target_type, target_id, created_at")
      .eq("id", parsedEntryId.data)
      .maybeSingle();
    if (error) {
      return (
        <>
          <h1 className="admin-title">Audit log</h1>
          <PageError message={`Detail audit gagal dimuat: ${error.message}`} />
        </>
      );
    }
    selectedEntry = data as AuditEntry | null;
  }
  if (hasSelectedEntry && !selectedEntry) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message="Entri audit tidak ditemukan." />
      </>
    );
  }

  const { data: selectedDetail, error: detailError } = selectedEntry
    ? await supabase
        .from("admin_audit_log")
        .select("before, after")
        .eq("id", selectedEntry.id)
        .maybeSingle()
    : { data: null, error: null };
  if (detailError) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message={`Detail audit gagal dimuat: ${detailError.message}`} />
      </>
    );
  }

  const adminIds = Array.from(
    new Set([
      ...entries.map((entry) => entry.admin_id),
      ...(selectedEntry ? [selectedEntry.admin_id] : []),
    ]),
  );
  const { data: adminProfiles, error: profilesError } =
    adminIds.length > 0
      ? await supabase.from("user_profiles").select("id, full_name").in("id", adminIds)
      : { data: [], error: null };
  if (profilesError) {
    return (
      <>
        <h1 className="admin-title">Audit log</h1>
        <PageError message={`Nama admin gagal dimuat: ${profilesError.message}`} />
      </>
    );
  }

  const adminNames = new Map(adminProfiles.map((profile) => [profile.id, profile.full_name]));
  const selectedAdminName = selectedEntry
    ? (adminNames.get(selectedEntry.admin_id) ?? "Admin")
    : null;

  return (
    <>
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Audit log</h1>
          <p className="admin-sub">Riwayat perubahan admin bersifat append-only.</p>
        </div>
        <Badge variant="info" icon="history">
          {entries.length} entri di halaman ini
        </Badge>
      </div>

      <form method="get" action="/audit" className="card card--pad mt-16">
        <div className="grid-2--even">
          <label className="field">
            <span className="label">Aksi</span>
            <input
              className="input"
              type="text"
              name="action"
              maxLength={100}
              defaultValue={filters.action}
              placeholder="Contoh: admin_set_suspension"
            />
          </label>
          <label className="field">
            <span className="label">ID admin</span>
            <input
              className="input"
              type="text"
              name="adminId"
              defaultValue={filters.adminId}
              placeholder="UUID admin"
            />
          </label>
          <label className="field">
            <span className="label">Dari tanggal (UTC)</span>
            <input className="input" type="date" name="from" defaultValue={filters.from} />
          </label>
          <label className="field">
            <span className="label">Sampai tanggal (UTC)</span>
            <input className="input" type="date" name="to" defaultValue={filters.to} />
          </label>
        </div>
        <div className="row gap-8 mt-12">
          <button className="btn btn--secondary" type="submit">
            <Icon name="search" />
            Terapkan filter
          </button>
          <a className="btn btn--outline" href="/audit">
            Hapus filter
          </a>
        </div>
      </form>

      {entries.length === 0 ? (
        <Card className="card--pad mt-20">
          <div className="empty">
            <div className="empty-icon">
              <Icon name="history" />
            </div>
            <h2>Tidak ada entri audit</h2>
            <p>Tidak ada perubahan yang cocok dengan filter ini.</p>
          </div>
        </Card>
      ) : (
        <div className="grid-2 mt-20">
          <section className="card" id="audit-entries">
            <div className="card--pad">
              <h2 style={{ fontSize: 16 }}>Riwayat Perubahan</h2>
              <p className="tiny">Urut terbaru dahulu. Data hanya-baca.</p>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Waktu / aksi</th>
                    <th>Admin</th>
                    <th>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <Link
                          className="t-title"
                          href={selectedEntryHref(entry.id, filters, cursor)}
                          aria-current={entry.id === selectedEntry?.id ? "true" : undefined}
                        >
                          {entry.action}
                        </Link>
                        <div className="t-sub">{formatDate(entry.created_at)}</div>
                      </td>
                      <td className="small">
                        {adminNames.get(entry.admin_id) ?? "Admin"}
                        <div className="t-sub">{entry.admin_id}</div>
                      </td>
                      <td className="tiny">
                        {entry.target_type ?? "—"}
                        {entry.target_id ? <div className="t-sub">{entry.target_id}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {nextCursor ? (
              <div className="card--pad">
                <Link className="btn btn--outline btn--sm" href={nextPageHref(filters, nextCursor)}>
                  Entri sebelumnya
                </Link>
              </div>
            ) : null}
          </section>

          {selectedEntry ? (
            <aside className="stack-lg" id="audit-detail">
              <Card className="card--pad admin-detail">
                <div className="row--between">
                  <h2 style={{ fontSize: 16 }}>Detail Audit</h2>
                  <Badge variant="info">{selectedEntry.action}</Badge>
                </div>
                <dl className="stack-sm small mt-12">
                  <div className="row--between">
                    <dt>Waktu</dt>
                    <dd>{formatDate(selectedEntry.created_at)}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Admin</dt>
                    <dd>{selectedAdminName}</dd>
                  </div>
                  <div className="row--between">
                    <dt>ID admin</dt>
                    <dd>{selectedEntry.admin_id}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Target</dt>
                    <dd>{selectedEntry.target_type ?? "—"}</dd>
                  </div>
                  {selectedEntry.target_id ? (
                    <div className="row--between">
                      <dt>ID target</dt>
                      <dd>{selectedEntry.target_id}</dd>
                    </div>
                  ) : null}
                  <div className="row--between">
                    <dt>ID entri</dt>
                    <dd>{selectedEntry.id}</dd>
                  </div>
                </dl>
                <div className="field mt-16">
                  <span className="label">Sebelum</span>
                  <JsonValue value={selectedDetail?.before ?? null} />
                </div>
                <div className="field mt-12">
                  <span className="label">Sesudah</span>
                  <JsonValue value={selectedDetail?.after ?? null} />
                </div>
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </>
  );
}
