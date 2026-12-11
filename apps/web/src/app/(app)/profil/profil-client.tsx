"use client";

import { Avatar, Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import { CATEGORY_LABELS } from "@/lib/job-meta";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Review } from "@/lib/types";

const SAMPLE_REVIEWS: Review[] = [
  {
    id: "sample-1",
    reviewerName: "Pak Budi",
    reviewerInitials: "PB",
    rating: 5,
    comment: "Datang tepat waktu dan sangat hati-hati mengangkat kulkas ke lantai 3. Terima kasih!",
    time: "2 hari lalu",
    jobTitle: "Bantu angkat kulkas",
  },
  {
    id: "sample-2",
    reviewerName: "Dina",
    reviewerInitials: "DN",
    rating: 4.8,
    comment: "Desainnya rapi dan cepat revisi. Recommended buat UMKM.",
    time: "5 hari lalu",
    jobTitle: "Desain poster",
  },
];

export function ProfilClient() {
  const { state, resetDemo, updateProfile, uploadAvatar, startIdentityVerification } = useDemo();
  const router = useRouter();
  const [largeText, setLargeText] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(state.profile.name);
  const [bio, setBio] = useState(state.profile.bio);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const reviews = state.reviews?.length ? state.reviews : SAMPLE_REVIEWS;
  const skills = useMemo(() => {
    if (state.profile.skills.length) return state.profile.skills;
    const set = new Set<string>();
    for (const job of state.mine) {
      if (job.status === "completed") set.add(CATEGORY_LABELS[job.category] ?? job.category);
    }
    return [...set].slice(0, 6);
  }, [state.profile.skills, state.mine]);

  async function shareProfile() {
    const url = `${window.location.origin}/profil`;
    const text = `Profil ${state.profile.name} di Siapsuruh — ${state.profile.rating}★`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Profil Siapsuruh", text, url }).catch(() => undefined);
      } else {
        await navigator.clipboard?.writeText(url);
        toast.success("Tautan profil disalin.");
      }
    } catch {
      toast.error("Gagal membagikan profil.");
    }
  }

  function openEditor() {
    setName(state.profile.name);
    setBio(state.profile.bio);
    setEditing(true);
  }

  async function saveProfile() {
    if (name.trim().length < 2) {
      toast.error("Nama minimal 2 karakter.");
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ name: name.trim(), bio: bio.trim() });
      toast.success("Profil diperbarui.");
      setEditing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const okType =
      /^image\/(jpeg|jpg|png|webp)$/i.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!okType) {
      toast.error("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    setUploading(true);
    try {
      await uploadAvatar(file);
      toast.success("Foto profil diperbarui.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal mengunggah foto.");
    } finally {
      setUploading(false);
    }
  }

  async function startVerification() {
    try {
      const url = await startIdentityVerification();
      if (/^https?:\/\//.test(url)) {
        window.location.href = url;
      } else {
        router.push(url);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memulai verifikasi.");
    }
  }

  async function signOut() {
    const supabase = getBrowserSupabase();
    if (supabase) {
      await supabase.auth.signOut();
      toast.success("Kamu sudah keluar.");
    }
    router.push("/masuk");
    router.refresh();
  }

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Profil &amp; Pengaturan</div>
          <div className="topbar-sub">Reputasi dan preferensi akunmu</div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Pengaturan"
          onClick={() =>
            document.getElementById("pengaturan")?.scrollIntoView({ behavior: "smooth" })
          }
        >
          <Icon name="settings" />
        </button>
      </div>

      <div className="grid-2">
        <div className="stack-lg">
          <Card className="card--pad">
            <div className="profile-head">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploading}
                aria-label="Ganti foto profil"
                style={{
                  position: "relative",
                  display: "block",
                  margin: "0 auto",
                  border: 0,
                  padding: 0,
                  background: "none",
                  cursor: uploading ? "default" : "pointer",
                }}
              >
                {state.profile.avatarUrl ? (
                  <span
                    className="avatar avatar--xl"
                    aria-hidden="true"
                    style={{
                      backgroundImage: `url(${state.profile.avatarUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                ) : (
                  <Avatar size="xl">{state.profile.initials}</Avatar>
                )}
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 4,
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    background: "var(--primary-ink)",
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    border: "2px solid var(--surface, #fff)",
                  }}
                >
                  <Icon name={uploading ? "refresh" : "camera"} className="icon--sm" />
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/jpg"
                hidden
                onChange={handleAvatar}
              />
              <div className="profile-name">{state.profile.name}</div>
              <div className="row gap-6 mt-4" style={{ justifyContent: "center" }}>
                <Badge variant="silver" icon="star-fill">
                  {state.profile.level}
                </Badge>
                {state.profile.verified ? (
                  <Badge variant="success" icon="check-circle">
                    Terverifikasi
                  </Badge>
                ) : (
                  <Badge variant="outline" icon="gpp-maybe">
                    Belum terverifikasi
                  </Badge>
                )}
              </div>
              <div
                className="row gap-8 mt-12"
                style={{ justifyContent: "center", flexWrap: "wrap" }}
              >
                <Button variant="outline" size="sm" onClick={openEditor}>
                  <Icon name="edit" /> Edit profil
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <Icon name="camera" /> {uploading ? "Mengunggah…" : "Ubah foto"}
                </Button>
                <Button variant="ghost" size="sm" onClick={shareProfile}>
                  <Icon name="share" /> Bagikan
                </Button>
              </div>
              <p className="profile-bio">{state.profile.bio || "Belum ada bio."}</p>
              {skills.length ? (
                <div
                  className="row gap-6 mt-12"
                  style={{ justifyContent: "center", flexWrap: "wrap" }}
                >
                  {skills.map((skill) => (
                    <span className="skill-chip" key={skill}>
                      {skill}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="row gap-6 mt-12 tiny" style={{ justifyContent: "center" }}>
                <Icon name="map-pin" className="icon--sm" /> Area aktif: {state.profile.area}
              </div>
            </div>
            <div className="divider" />
            <div className="stat-grid">
              <div className="stat">
                <div className="stat-value">{state.profile.rating.toLocaleString("id-ID")}</div>
                <div className="stat-label">Rating</div>
              </div>
              <div className="stat">
                <div className="stat-value">{state.profile.reviews}</div>
                <div className="stat-label">Ulasan</div>
              </div>
              <div className="stat">
                <div className="stat-value">{state.profile.completed}</div>
                <div className="stat-label">Tugas selesai</div>
              </div>
            </div>
            <div className="divider" />
            <div className="row--between small">
              <span className="muted">Penyelesaian tugas</span>
              <strong>{state.profile.completionRate}%</strong>
            </div>
            <div className="progress mt-8">
              <span
                style={{ width: `${state.profile.completionRate}%`, background: "var(--success)" }}
              />
            </div>
            <div className="row--between small mt-12">
              <span className="muted">Level berikutnya</span>
              <strong style={{ color: "var(--tier-gold)" }}>{state.profile.pointsToNext}</strong>
            </div>
            <div className="progress mt-8">
              <span
                style={{
                  width: `${Math.round(state.profile.nextLevel?.percent ?? 100)}%`,
                  background: "var(--gold)",
                }}
              />
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Ringkasan akun</h2>
              <Badge variant="outline">{state.profile.completed} tugas selesai</Badge>
            </div>
            <div className="row--between small">
              <span className="muted">Saldo dompet</span>
              <strong>{formatRupiah(state.balance)}</strong>
            </div>
            <div className="row--between small mt-4">
              <span className="muted">Dana di escrow</span>
              <strong>{formatRupiah(state.escrow)}</strong>
            </div>
            <div className="row--between small mt-4">
              <span className="muted">Poin</span>
              <strong style={{ color: "var(--tier-gold)" }}>{state.points}</strong>
            </div>
            <div className="row gap-8 mt-12">
              <Button asChild variant="outline" size="sm" className="grow">
                <Link href="/dompet">
                  <Icon name="wallet" /> Dompet
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="grow">
                <Link href="/tugasku">
                  <Icon name="clipboard" /> Tugasku
                </Link>
              </Button>
            </div>
          </Card>

          {editing ? (
            <Card className="card--pad">
              <div className="card-head">
                <h2>Edit profil</h2>
              </div>
              <label className="label" htmlFor="profileName">
                Nama
              </label>
              <input
                id="profileName"
                className="input"
                value={name}
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
              />
              <label className="label mt-12" htmlFor="profileBio">
                Bio
              </label>
              <textarea
                id="profileBio"
                className="input"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
              />
              <div className="row gap-8 mt-12">
                <Button onClick={saveProfile} disabled={saving}>
                  <Icon name="check" /> {saving ? "Menyimpan…" : "Simpan"}
                </Button>
                <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                  Batal
                </Button>
              </div>
            </Card>
          ) : null}

          <Card className="card--pad">
            <div className="card-head">
              <h2>Ulasan terbaru</h2>
              <Badge variant="outline">{reviews.length}</Badge>
            </div>
            <div className="stack">
              {reviews.length === 0 ? (
                <div className="empty" style={{ padding: "20px 8px" }}>
                  <div className="empty-icon">
                    <Icon name="star-fill" />
                  </div>
                  <h3>Belum ada ulasan</h3>
                  <p>Selesaikan tugas pertamamu untuk mendapat ulasan.</p>
                </div>
              ) : (
                reviews.map((review, index) => (
                  <div key={review.id}>
                    <div className="row gap-10 row--top">
                      <Avatar variant={index % 2 === 0 ? "teal" : "gold"}>
                        {review.reviewerInitials}
                      </Avatar>
                      <div className="grow">
                        <div className="row--between">
                          <span className="strong" style={{ fontSize: 13.5 }}>
                            {review.reviewerName}
                          </span>
                          <span className="rating-inline">
                            <Icon name="star-fill" /> {review.rating.toLocaleString("id-ID")}
                          </span>
                        </div>
                        {review.comment ? <p className="small mt-4">“{review.comment}”</p> : null}
                        <div className="tiny mt-4">
                          {review.time} • {review.jobTitle}
                        </div>
                      </div>
                    </div>
                    {index === reviews.length - 1 ? null : (
                      <div className="divider" style={{ margin: "10px 0" }} />
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        <aside className="stack-lg sticky-col">
          <Card
            className="card--pad-lg"
            style={{
              background: "linear-gradient(135deg,#12395a,#2f5f87)",
              border: 0,
              color: "#fff",
            }}
          >
            <div className="row gap-12">
              <span
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 13,
                  background: "rgba(255,255,255,.16)",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <Icon name="install-mobile" />
              </span>
              <div className="grow">
                <div className="strong" style={{ fontSize: 15 }}>
                  Pasang aplikasi ke layar utama
                </div>
                <div style={{ fontSize: 12.5, opacity: 0.85 }}>
                  Akses lebih cepat &amp; terima notifikasi.
                </div>
              </div>
            </div>
            <Button
              block
              className="mt-16"
              style={{ background: "#fff", color: "var(--primary-ink)" }}
              onClick={() => toast.info("Prompt pemasangan PWA dibuka (demo).")}
            >
              <Icon name="install-mobile" /> Pasang Siapsuruh
            </Button>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Verifikasi &amp; kepercayaan</h2>
              <Badge
                variant={state.profile.verified ? "success" : "outline"}
                icon={state.profile.verified ? "check-circle" : "gpp-maybe"}
              >
                {state.profile.verified ? "Terverifikasi" : "Belum"}
              </Badge>
            </div>
            <p className="small muted">
              Verifikasi identitas menjaga keamanan tugas offline dan mencegah penipuan. Kami tidak
              menyimpan foto dokumenmu.
            </p>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="install-mobile" />
              </span>
              <div className="grow">
                <div className="s-title">Nomor telepon</div>
                <div className="s-sub">
                  {state.profile.phoneVerified ? "Terverifikasi" : "Belum diverifikasi"}
                </div>
              </div>
              {state.profile.phoneVerified ? (
                <Badge variant="success">Aktif</Badge>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toast.info("Verifikasi telepon segera hadir.")}
                >
                  Verifikasi
                </Button>
              )}
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="user" />
              </span>
              <div className="grow">
                <div className="s-title">Identitas (KTP)</div>
                <div className="s-sub">
                  {state.profile.identityStatus === "verified"
                    ? "Terverifikasi"
                    : state.profile.identityStatus === "pending"
                      ? "Sedang ditinjau"
                      : state.profile.identityStatus === "rejected"
                        ? "Ditolak, coba lagi"
                        : "Belum diverifikasi"}
                </div>
              </div>
              {state.profile.identityStatus === "verified" ? (
                <Badge variant="success">Aktif</Badge>
              ) : (
                <Button variant="ghost" size="sm" onClick={startVerification}>
                  Mulai
                </Button>
              )}
            </div>
          </Card>

          <Card className="card--pad" id="pengaturan">
            <div className="card-head">
              <h2>Pengaturan</h2>
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="language" />
              </span>
              <div className="grow">
                <div className="s-title">Ukuran teks</div>
                <div className="s-sub">Buat lebih mudah dibaca</div>
              </div>
              <div className="segmented" style={{ width: "auto" }}>
                <button
                  type="button"
                  className={largeText ? "" : "is-active"}
                  style={{ minHeight: 32, padding: "0 10px", fontSize: 12 }}
                  onClick={() => {
                    setLargeText(false);
                    document.documentElement.classList.remove("text-lg-root");
                  }}
                >
                  Normal
                </button>
                <button
                  type="button"
                  className={largeText ? "is-active" : ""}
                  style={{ minHeight: 32, padding: "0 10px", fontSize: 12 }}
                  onClick={() => {
                    setLargeText(true);
                    document.documentElement.classList.add("text-lg-root");
                  }}
                >
                  Besar
                </button>
              </div>
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="bell" />
              </span>
              <div className="grow">
                <div className="s-title">Notifikasi tugas terdekat</div>
                <div className="s-sub">Push &amp; in-app</div>
              </div>
              <button
                type="button"
                className={`switch${notifications ? " is-on" : ""}`}
                role="switch"
                aria-label="Notifikasi tugas terdekat"
                aria-checked={notifications}
                onClick={() => {
                  setNotifications((value) => !value);
                  toast.success(notifications ? "Notifikasi dimatikan." : "Notifikasi diaktifkan.");
                }}
              />
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="lock" />
              </span>
              <div className="grow">
                <div className="s-title">Privasi &amp; keamanan</div>
                <div className="s-sub">Sesi, perangkat, data</div>
              </div>
              <Icon name="chevron-right" className="icon--sm" />
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="help" />
              </span>
              <div className="grow">
                <div className="s-title">Pusat bantuan</div>
                <div className="s-sub">Panduan &amp; kontak</div>
              </div>
              <Icon name="chevron-right" className="icon--sm" />
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="scale" />
              </span>
              <div className="grow">
                <div className="s-title">Syarat &amp; kebijakan</div>
                <div className="s-sub">Privasi dan layanan</div>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/syarat">Buka</Link>
              </Button>
            </div>
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="refresh" />
              </span>
              <div className="grow">
                <div className="s-title">Reset data demo</div>
                <div className="s-sub">Kembalikan saldo, tugas, dan riwayat awal</div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  resetDemo();
                  toast.success("Data demo direset.");
                }}
              >
                Reset
              </Button>
            </div>
          </Card>

          <Button
            variant="outline"
            block
            style={{ color: "var(--danger)", borderColor: "#fecaca" }}
            onClick={signOut}
          >
            <Icon name="logout" /> Keluar Akun
          </Button>
          <p className="tiny center">Siapsuruh v3.1 • Web PWA</p>
        </aside>
      </div>
    </>
  );
}
