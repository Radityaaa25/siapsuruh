import { createAdminSupabase } from "@siapsuruh/db";
import { Avatar, Badge, Button, Card, Divider, Icon, Logo } from "@siapsuruh/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { seedState } from "@/lib/demo-data";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PublicReview = {
  id: string;
  reviewerName: string;
  reviewerInitials: string;
  rating: number;
  comment: string;
  time: string;
  jobTitle: string;
};

type PublicProfile = {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string;
  bio: string;
  area: string;
  rating: number;
  reviewCount: number;
  completed: number;
  level: "Bronze" | "Silver" | "Gold";
  verified: boolean;
  skills: string[];
  reviews: PublicReview[];
  isDemo: boolean;
};

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function mapLevel(level: string | null | undefined): PublicProfile["level"] {
  if (level === "gold") return "Gold";
  if (level === "bronze") return "Bronze";
  return "Silver";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function demoProfile(): PublicProfile {
  const profile = seedState.profile;
  return {
    id: "demo",
    name: profile.name,
    initials: profile.initials,
    avatarUrl: profile.avatarUrl,
    bio: profile.bio,
    area: profile.area,
    rating: profile.rating,
    reviewCount: profile.reviews,
    completed: profile.completed,
    level: profile.level,
    verified: profile.identityStatus === "verified" || profile.verified,
    skills: profile.skills,
    reviews: [],
    isDemo: true,
  };
}

const getPublicProfile = cache(async (id: string): Promise<PublicProfile | null> => {
  if (id === "demo") return demoProfile();
  if (!UUID_RE.test(id)) return null;

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return null;
  }

  const { data: profile, error } = await admin
    .from("user_profiles")
    .select(
      "id,full_name,avatar_url,bio,avg_rating,rating_count,completed_jobs,level,identity_status",
    )
    .eq("id", id)
    .maybeSingle<{
      id: string;
      full_name: string;
      avatar_url: string | null;
      bio: string | null;
      avg_rating: number | string | null;
      rating_count: number;
      completed_jobs: number;
      level: "bronze" | "silver" | "gold";
      identity_status: "unverified" | "pending" | "verified" | "rejected";
    }>();

  if (error || !profile) return null;

  const { data: reviewRows } = await admin
    .from("job_reviews")
    .select("id,job_id,reviewer_id,rating,comment,created_at")
    .eq("reviewee_id", id)
    .not("revealed_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(8)
    .returns<
      {
        id: string;
        job_id: string;
        reviewer_id: string;
        rating: number;
        comment: string | null;
        created_at: string;
      }[]
    >();

  const rows = reviewRows ?? [];
  const reviewerIds = [...new Set(rows.map((row) => row.reviewer_id))];
  const jobIds = [...new Set(rows.map((row) => row.job_id))];

  const [reviewersResult, jobsResult] = await Promise.all([
    reviewerIds.length
      ? admin.from("user_profiles").select("id,full_name").in("id", reviewerIds)
      : Promise.resolve({ data: [], error: null }),
    jobIds.length
      ? admin.from("micro_jobs").select("id,title").in("id", jobIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const reviewerMap = new Map(
    (reviewersResult.data ?? []).map((row) => [row.id, row.full_name as string]),
  );
  const jobMap = new Map((jobsResult.data ?? []).map((row) => [row.id, row.title as string]));

  return {
    id: profile.id,
    name: profile.full_name,
    initials: initials(profile.full_name) || profile.id.slice(0, 2).toUpperCase(),
    avatarUrl: profile.avatar_url ?? undefined,
    bio: profile.bio ?? "",
    area: "",
    rating: Number(Number(profile.avg_rating ?? 0).toFixed(1)),
    reviewCount: profile.rating_count,
    completed: profile.completed_jobs,
    level: mapLevel(profile.level),
    verified: profile.identity_status === "verified",
    skills: [],
    reviews: rows.map((row) => {
      const reviewerName = reviewerMap.get(row.reviewer_id) ?? "Pengguna Siapsuruh";
      return {
        id: row.id,
        reviewerName,
        reviewerInitials: initials(reviewerName),
        rating: row.rating,
        comment: row.comment ?? "",
        time: formatDate(row.created_at),
        jobTitle: jobMap.get(row.job_id) ?? "Tugas",
      };
    }),
    isDemo: false,
  };
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const profile = await getPublicProfile(id);
  if (!profile) return { title: "Profil tidak ditemukan" };
  return {
    title: `${profile.name} — Profil Siapsuruh`,
    description: profile.bio || `Lihat reputasi ${profile.name} di Siapsuruh.`,
  };
}

export const revalidate = 60;

export default async function PublicProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getPublicProfile(id);
  if (!profile) notFound();

  return (
    <>
      <header className="marketing-nav">
        <div className="marketing-nav-inner">
          <Logo href="/" />
          <div className="row gap-8">
            <Button asChild variant="ghost" size="sm">
              <Link href="/masuk">
                <Icon name="arrow-right" /> Masuk
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/masuk">Cari bantuan</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="page page--narrow" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <Card className="card--pad">
          <div className="profile-head">
            {profile.avatarUrl ? (
              <span
                className="avatar avatar--xl"
                aria-hidden="true"
                style={{
                  backgroundImage: `url(${profile.avatarUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
            ) : (
              <Avatar size="xl">{profile.initials}</Avatar>
            )}
            <h1 className="profile-name" style={{ fontSize: "1.625rem" }}>
              {profile.name}
            </h1>
            <div className="row gap-6 mt-4" style={{ justifyContent: "center", flexWrap: "wrap" }}>
              <Badge
                variant={profile.level.toLowerCase() as "gold" | "silver" | "bronze"}
                icon="star-fill"
              >
                {profile.level}
              </Badge>
              {profile.verified ? (
                <Badge variant="success" icon="check-circle">
                  Identitas terverifikasi
                </Badge>
              ) : (
                <Badge variant="outline" icon="gpp-maybe">
                  Belum terverifikasi
                </Badge>
              )}
              {profile.isDemo ? (
                <Badge variant="outline" icon="info">
                  Profil demo
                </Badge>
              ) : null}
            </div>
            {profile.bio ? <p className="mt-12">{profile.bio}</p> : null}
            {profile.area ? <p className="text-muted">{profile.area}</p> : null}
          </div>

          <Divider />

          <div className="stat-grid" style={{ marginTop: 12 }}>
            <div className="stat">
              <div className="stat-value">{profile.rating.toFixed(1)}★</div>
              <div className="stat-label">{profile.reviewCount} ulasan</div>
            </div>
            <div className="stat">
              <div className="stat-value">{profile.completed}</div>
              <div className="stat-label">Tugas selesai</div>
            </div>
            <div className="stat">
              <div className="stat-value">{profile.verified ? "Aman" : "Baru"}</div>
              <div className="stat-label">Status identitas</div>
            </div>
          </div>

          {profile.skills.length ? (
            <>
              <Divider />
              <div className="row gap-6 mt-12" style={{ flexWrap: "wrap" }}>
                {profile.skills.map((skill) => (
                  <Badge key={skill} variant="outline">
                    {skill}
                  </Badge>
                ))}
              </div>
            </>
          ) : null}
        </Card>

        <Card className="card--pad mt-16">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 800 }}>Ulasan publik</h2>
            <Badge variant="outline" icon="message">
              {profile.reviews.length}
            </Badge>
          </div>
          <Divider />
          {profile.reviews.length ? (
            <div className="stack">
              {profile.reviews.map((review) => (
                <div key={review.id} className="stack" style={{ gap: 4 }}>
                  <div className="row gap-8" style={{ alignItems: "center" }}>
                    <Avatar size="sm">{review.reviewerInitials}</Avatar>
                    <div className="grow">
                      <div className="u-name">{review.reviewerName}</div>
                      <div className="u-meta">
                        {review.jobTitle} · {review.time}
                      </div>
                    </div>
                    <Badge variant="warning" icon="star-fill">
                      {review.rating.toFixed(1)}
                    </Badge>
                  </div>
                  <p>{review.comment}</p>
                  <Divider />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted mt-12">
              Belum ada ulasan publik. Ulasan muncul setelah kedua pihak saling menilai.
            </p>
          )}
        </Card>

        <div className="notice notice--info mt-24">
          <Icon name="shield-check" />
          <span>
            Hanya reputasi dan ulasan publik yang ditampilkan. Nomor telepon, rekening, dan dokumen
            identitas tidak pernah dibagikan.
          </span>
        </div>

        <div className="row gap-8 mt-24" style={{ justifyContent: "center" }}>
          <Button asChild variant="outline">
            <Link href="/masuk">
              <Icon name="arrow-left" /> Masuk ke Siapsuruh
            </Link>
          </Button>
          <Button asChild>
            <Link href="/masuk">Butuh bantuan?</Link>
          </Button>
        </div>
      </main>
    </>
  );
}
