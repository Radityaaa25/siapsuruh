import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { AdminReviewCursor, AdminUserId, AdminUserSearch } from "@siapsuruh/validators";
import Link from "next/link";
import { AdminIdentityReviewForm } from "@/components/admin-identity-review-form";
import { AdminSuspensionForm } from "@/components/admin-suspension-form";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const PAGE_SIZE = 25;

type UsersPageProps = {
  searchParams: Promise<{
    cursorAt?: string;
    cursorId?: string;
    identity?: string;
    q?: string;
    updated?: string;
    user?: string;
  }>;
};

type UserProfile = {
  id: string;
  full_name: string;
  completed_jobs: number;
  created_at: string;
  phone_verified_at: string | null;
  identity_status: string;
};

type UserAccount = {
  user_id: string;
  cancelled_jobs: number;
  strike_count: number;
  suspended_until: string | null;
};

type AdminUser = UserProfile & { account: UserAccount | null };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function isSuspended(until: string | null) {
  return until !== null && new Date(until).getTime() > Date.now();
}

function identityStatusLabel(status: string) {
  switch (status) {
    case "pending":
      return "Menunggu tinjauan";
    case "verified":
      return "Terverifikasi";
    case "rejected":
      return "Ditolak";
    default:
      return "Belum diverifikasi";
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

function selectedUserHref(
  userId: string,
  search: string,
  cursor: { createdAt: string; id: string } | null,
) {
  const params = new URLSearchParams({ user: userId });
  if (search) params.set("q", search);
  if (cursor) {
    params.set("cursorAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  return `/users?${params.toString()}`;
}

function UserActionNotice({ updated, identity }: { updated?: string; identity?: string }) {
  if (updated === "suspended") {
    return (
      <div className="card card--subtle card--pad mt-16" role="status">
        Suspensi pengguna berhasil diterapkan.
      </div>
    );
  }
  if (updated === "unsuspended") {
    return (
      <div className="card card--subtle card--pad mt-16" role="status">
        Suspensi pengguna berhasil dicabut.
      </div>
    );
  }
  if (identity === "verified" || identity === "rejected") {
    return (
      <div className="card card--subtle card--pad mt-16" role="status">
        Verifikasi identitas berhasil {identity === "verified" ? "disetujui" : "ditolak"}.
      </div>
    );
  }
  return null;
}

export default async function UsersPage({ searchParams }: UsersPageProps) {
  const params = await searchParams;
  const rawSearch = params.q ?? "";
  const parsedSearch = AdminUserSearch.safeParse(rawSearch);
  if (!parsedSearch.success) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message="Kata pencarian maksimal 80 karakter." />
      </>
    );
  }
  const search = parsedSearch.data;

  const hasCursor = params.cursorAt !== undefined || params.cursorId !== undefined;
  const parsedCursor = AdminReviewCursor.safeParse({
    createdAt: params.cursorAt,
    id: params.cursorId,
  });
  if (hasCursor && !parsedCursor.success) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message="Penanda halaman pengguna tidak valid." />
      </>
    );
  }

  const hasSelectedUser = params.user !== undefined;
  const parsedUserId = hasSelectedUser ? AdminUserId.safeParse(params.user) : null;
  if (parsedUserId && !parsedUserId.success) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message="ID pengguna yang dipilih tidak valid." />
      </>
    );
  }

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  let usersQuery = supabase
    .from("user_profiles")
    .select("id, full_name, completed_jobs, created_at, phone_verified_at, identity_status")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (search) {
    const uuid = AdminUserId.safeParse(search);
    if (uuid.success) {
      usersQuery = usersQuery.eq("id", uuid.data);
    } else {
      const escapedSearch = search.replace(/[\\%_]/g, "\\$&");
      usersQuery = usersQuery.ilike("full_name", `%${escapedSearch}%`);
    }
  }
  if (hasCursor && parsedCursor.success) {
    const cursor = parsedCursor.data;
    usersQuery = usersQuery.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data: userRows, error: usersError } = await usersQuery;
  if (usersError) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message={`Daftar pengguna gagal dimuat: ${usersError.message}`} />
      </>
    );
  }

  const hasMore = userRows.length > PAGE_SIZE;
  const usersPage = userRows.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? usersPage[usersPage.length - 1] : null;
  const cursor = hasCursor && parsedCursor.success ? parsedCursor.data : null;

  let selectedProfile: UserProfile | null = parsedUserId?.success
    ? (usersPage.find((user) => user.id === parsedUserId.data) ?? null)
    : (usersPage[0] ?? null);
  if (parsedUserId?.success && !selectedProfile) {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("id, full_name, completed_jobs, created_at, phone_verified_at, identity_status")
      .eq("id", parsedUserId.data)
      .maybeSingle();
    if (error) {
      return (
        <>
          <h1 className="admin-title">Pengguna</h1>
          <PageError message={`Detail pengguna gagal dimuat: ${error.message}`} />
        </>
      );
    }
    selectedProfile = data;
  }

  if (hasSelectedUser && !selectedProfile) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message="Pengguna tidak ditemukan." />
      </>
    );
  }

  const accountIds = Array.from(
    new Set([
      ...usersPage.map((user) => user.id),
      ...(selectedProfile ? [selectedProfile.id] : []),
    ]),
  );
  const { data: accountRows, error: accountsError } =
    accountIds.length > 0
      ? await supabase
          .from("user_accounts")
          .select("user_id, cancelled_jobs, strike_count, suspended_until")
          .in("user_id", accountIds)
      : { data: [], error: null };
  if (accountsError) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message={`Sinyal akun gagal dimuat: ${accountsError.message}`} />
      </>
    );
  }

  const accountsByUserId = new Map(accountRows.map((account) => [account.user_id, account]));
  const users: AdminUser[] = usersPage.map((profile) => ({
    ...profile,
    account: accountsByUserId.get(profile.id) ?? null,
  }));
  const selectedUser: AdminUser | null = selectedProfile
    ? { ...selectedProfile, account: accountsByUserId.get(selectedProfile.id) ?? null }
    : null;

  let blockRows: { blocker_id: string; blocked_id: string; created_at: string }[] = [];
  let identitySessions: {
    id: string;
    provider: string;
    status: string;
    created_at: string;
    updated_at: string;
  }[] = [];

  if (selectedUser) {
    const [blocksResult, identityResult] = await Promise.all([
      supabase
        .from("user_blocks")
        .select("blocker_id, blocked_id, created_at")
        .or(`blocker_id.eq.${selectedUser.id},blocked_id.eq.${selectedUser.id}`)
        .order("created_at", { ascending: false })
        .limit(25),
      supabase
        .from("identity_sessions")
        .select("id, provider, status, created_at, updated_at")
        .eq("user_id", selectedUser.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    if (blocksResult.error || identityResult.error) {
      return (
        <>
          <h1 className="admin-title">Pengguna</h1>
          <PageError
            message={`Detail keamanan gagal dimuat: ${blocksResult.error?.message ?? identityResult.error?.message}`}
          />
        </>
      );
    }
    blockRows = blocksResult.data;
    identitySessions = identityResult.data;
  }

  const counterpartIds = selectedUser
    ? Array.from(
        new Set(
          blockRows.map((block) =>
            block.blocker_id === selectedUser.id ? block.blocked_id : block.blocker_id,
          ),
        ),
      )
    : [];
  const { data: counterpartProfiles, error: counterpartError } =
    counterpartIds.length > 0
      ? await supabase.from("user_profiles").select("id, full_name").in("id", counterpartIds)
      : { data: [], error: null };
  if (counterpartError) {
    return (
      <>
        <h1 className="admin-title">Pengguna</h1>
        <PageError message={`Relasi blokir gagal dimuat: ${counterpartError.message}`} />
      </>
    );
  }
  const counterpartNames = new Map(
    counterpartProfiles.map((profile) => [profile.id, profile.full_name]),
  );
  const notice =
    params.updated === "suspended" || params.updated === "unsuspended" ? params.updated : undefined;
  const identityNotice =
    params.identity === "verified" || params.identity === "rejected" ? params.identity : undefined;
  const activeSuspension = isSuspended(selectedUser?.account?.suspended_until ?? null);

  return (
    <>
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Pengguna</h1>
          <p className="admin-sub">Cari akun dan tinjau sinyal keamanan pengguna.</p>
        </div>
        <Badge variant="info" icon="users">
          {users.length} pengguna di halaman ini
        </Badge>
      </div>

      <UserActionNotice updated={notice} identity={identityNotice} />

      <form method="get" action="/users" className="row gap-8 mt-16">
        <label className="field grow">
          <span className="sr-only">Cari nama atau UUID pengguna</span>
          <input
            className="input"
            type="search"
            name="q"
            maxLength={80}
            defaultValue={search}
            placeholder="Cari nama atau UUID pengguna"
          />
        </label>
        <Button type="submit" variant="secondary">
          <Icon name="search" />
          Cari
        </Button>
      </form>

      {users.length === 0 && !selectedUser ? (
        <Card className="card--pad mt-20">
          <div className="empty">
            <div className="empty-icon">
              <Icon name="search" />
            </div>
            <h2>Pengguna tidak ditemukan</h2>
            <p>Coba kata kunci atau UUID lain.</p>
          </div>
        </Card>
      ) : (
        <div className="grid-2 mt-20">
          <section className="card" id="users">
            <div className="card--pad">
              <h2 style={{ fontSize: 16 }}>Daftar Pengguna</h2>
              <p className="tiny">Suspensi aktif ditandai pada status akun.</p>
            </div>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Pengguna</th>
                    <th>Identitas</th>
                    <th>Sinyal</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const suspended = isSuspended(user.account?.suspended_until ?? null);
                    return (
                      <tr key={user.id}>
                        <td>
                          <Link
                            className="t-title"
                            href={selectedUserHref(user.id, search, cursor)}
                            aria-current={user.id === selectedUser?.id ? "true" : undefined}
                          >
                            {user.full_name}
                          </Link>
                          <div className="t-sub">{user.id}</div>
                        </td>
                        <td className="small">{identityStatusLabel(user.identity_status)}</td>
                        <td className="tiny">
                          {suspended ? "Disuspensi" : "Aktif"} · {user.account?.strike_count ?? 0}{" "}
                          strike
                        </td>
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
                  href={`/users?${new URLSearchParams({
                    ...(search ? { q: search } : {}),
                    cursorAt: nextCursor.created_at,
                    cursorId: nextCursor.id,
                  }).toString()}`}
                >
                  Pengguna berikutnya
                </Link>
              </div>
            ) : null}
          </section>

          {selectedUser ? (
            <aside className="stack-lg" id="user-detail">
              <Card className="card--pad admin-detail">
                <div className="row--between">
                  <h2 style={{ fontSize: 16 }}>Detail Pengguna</h2>
                  <Badge variant={activeSuspension ? "danger" : "success"}>
                    {activeSuspension ? "Disuspensi" : "Aktif"}
                  </Badge>
                </div>
                <div className="field mt-12">
                  <span className="label">Identitas</span>
                  <div className="small strong">{selectedUser.full_name}</div>
                  <div className="tiny mt-4">{selectedUser.id}</div>
                  <div className="tiny mt-4">Bergabung {formatDate(selectedUser.created_at)}</div>
                </div>
                <dl className="stack-sm small mt-12">
                  <div className="row--between">
                    <dt>Status identitas</dt>
                    <dd>{identityStatusLabel(selectedUser.identity_status)}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Telepon terverifikasi</dt>
                    <dd>{selectedUser.phone_verified_at ? "Ya" : "Tidak"}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Tugas selesai</dt>
                    <dd>{selectedUser.completed_jobs}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Tugas dibatalkan</dt>
                    <dd>{selectedUser.account?.cancelled_jobs ?? 0}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Strike</dt>
                    <dd>{selectedUser.account?.strike_count ?? 0}</dd>
                  </div>
                  <div className="row--between">
                    <dt>Suspensi sampai</dt>
                    <dd>
                      {selectedUser.account?.suspended_until
                        ? formatDate(selectedUser.account.suspended_until)
                        : "Tidak ada"}
                    </dd>
                  </div>
                </dl>
                {selectedUser.account ? (
                  <AdminSuspensionForm
                    userId={selectedUser.id}
                    search={search}
                    isSuspended={activeSuspension}
                  />
                ) : (
                  <p className="small mt-16" role="alert">
                    Data akun tidak tersedia; tindakan suspensi dinonaktifkan.
                  </p>
                )}
              </Card>

              <Card className="card--pad">
                <h2 style={{ fontSize: 16 }}>Blokir Pengguna</h2>
                {blockRows.length > 0 ? (
                  <ul className="stack-sm small mt-12">
                    {blockRows.map((block) => {
                      const counterpartId =
                        block.blocker_id === selectedUser.id ? block.blocked_id : block.blocker_id;
                      const name = counterpartNames.get(counterpartId) ?? "Pengguna";
                      return (
                        <li
                          className="row--between"
                          key={`${block.blocker_id}:${block.blocked_id}`}
                        >
                          <span>
                            {block.blocker_id === selectedUser.id
                              ? "Diblokir oleh akun ini:"
                              : "Memblokir akun ini:"}{" "}
                            <strong>{name}</strong>
                          </span>
                          <span className="tiny">{formatDate(block.created_at)}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="tiny mt-8">Tidak ada relasi blokir tercatat.</p>
                )}
              </Card>

              <Card className="card--pad">
                <h2 style={{ fontSize: 16 }}>Sesi Verifikasi Identitas</h2>
                {identitySessions.length > 0 ? (
                  <ul className="stack-md mt-12">
                    {identitySessions.map((session) => (
                      <li className="card card--subtle card--pad" key={session.id}>
                        <div className="row--between">
                          <div>
                            <div className="small strong">
                              {identityStatusLabel(session.status)}
                            </div>
                            <div className="tiny mt-4">
                              Provider {session.provider} · {formatDate(session.created_at)}
                            </div>
                          </div>
                          {session.status === "pending" &&
                          selectedUser.identity_status === "pending" ? (
                            <Badge variant="warning">Perlu ditinjau</Badge>
                          ) : null}
                        </div>
                        {session.status === "pending" &&
                        selectedUser.identity_status === "pending" ? (
                          <AdminIdentityReviewForm
                            sessionId={session.id}
                            userId={selectedUser.id}
                            search={search}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tiny mt-8">Belum ada sesi verifikasi.</p>
                )}
              </Card>
            </aside>
          ) : null}
        </div>
      )}
    </>
  );
}
