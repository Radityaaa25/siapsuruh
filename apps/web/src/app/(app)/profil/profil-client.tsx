"use client";

import { Avatar, Badge, Button, Card, Icon, Input } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import { CATEGORY_LABELS } from "@/lib/job-meta";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { isSupabaseConfigured } from "@/lib/supabase/config";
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
  const {
    state,
    userId,
    resetDemo,
    updateProfile,
    uploadAvatar,
    startIdentityVerification,
    completeDemoPhone,
  } = useDemo();
  const router = useRouter();
  const [largeText, setLargeText] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [phoneStep, setPhoneStep] = useState<"idle" | "code">("idle");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(state.profile.name);
  const [bio, setBio] = useState(state.profile.bio);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing) {
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [editing]);

  useEffect(() => {
    try {
      const savedText = window.localStorage.getItem("siapsuruh:text-large") === "1";
      const savedNotify = window.localStorage.getItem("siapsuruh:notifications") !== "0";
      setLargeText(savedText);
      setNotifications(savedNotify);
      document.documentElement.classList.toggle("text-lg-root", savedText);
    } catch {
      // Preferensi tetap berjalan di memori bila localStorage diblokir.
    }
  }, []);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    void supabase.auth
      .getUser()
      .then(
        (result: {
          data: { user: { email?: string | null; email_confirmed_at?: string | null } | null };
        }) => {
          setEmail(result.data.user?.email ?? null);
          setEmailVerified(Boolean(result.data.user?.email_confirmed_at));
        },
      );
  }, []);

  const identityVerified =
    state.profile.identityStatus === "verified" ||
    (state.profile.identityStatus === undefined && state.profile.verified);
  const identityStatus =
    state.profile.identityStatus ?? (identityVerified ? "verified" : "unverified");

  const reviews = state.reviews?.length
    ? state.reviews
    : isSupabaseConfigured()
      ? []
      : SAMPLE_REVIEWS;
  const skills = useMemo(() => {
    if (state.profile.skills.length) return state.profile.skills;
    const set = new Set<string>();
    for (const job of state.mine) {
      if (job.status === "completed") set.add(CATEGORY_LABELS[job.category] ?? job.category);
    }
    return [...set].slice(0, 6);
  }, [state.profile.skills, state.mine]);

  async function shareProfile() {
    const url = `${window.location.origin}/p/${encodeURIComponent(userId)}`;
    const text = `Profil ${state.profile.name} di Siapsuruh — ${state.profile.rating}★`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Profil Siapsuruh", text, url });
        return;
      }
      if (!navigator.clipboard) throw new Error("Clipboard tidak tersedia.");
      await navigator.clipboard.writeText(url);
      toast.success("Tautan profil disalin.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Gagal membagikan profil.");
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
      file.type.startsWith("image/") ||
      /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
    if (!okType) {
      toast.error("Pilih file gambar (JPG, PNG, WebP, atau HEIC).");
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
    if (verifying) return;
    setVerifying(true);
    try {
      const url = await startIdentityVerification();
      if (/^https?:\/\//.test(url)) {
        window.location.href = url;
      } else {
        router.push(url);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memulai verifikasi.");
      setVerifying(false);
    }
  }

  function setTextSize(large: boolean) {
    setLargeText(large);
    document.documentElement.classList.toggle("text-lg-root", large);
    try {
      window.localStorage.setItem("siapsuruh:text-large", large ? "1" : "0");
    } catch {
      // Abaikan bila penyimpanan diblokir.
    }
  }

  async function toggleNotifications() {
    const next = !notifications;
    if (next && typeof Notification !== "undefined" && Notification.permission === "default") {
      try {
        const permission = await Notification.requestPermission();
        if (permission === "denied") {
          toast.info("Izin browser ditolak. Preferensi in-app tetap diaktifkan.");
        }
      } catch {
        // Browser lama bisa melempar error; preferensi in-app tetap disimpan.
      }
    }
    setNotifications(next);
    try {
      window.localStorage.setItem("siapsuruh:notifications", next ? "1" : "0");
    } catch {
      // Abaikan bila penyimpanan diblokir.
    }
    toast.success(next ? "Notifikasi diaktifkan." : "Notifikasi dimatikan.");
  }

  async function verifyPhone() {
    if (phoneCode.trim() !== "246810") {
      toast.error("Kode OTP salah. Gunakan kode demo 246810.");
      return;
    }
    setPhoneBusy(true);
    try {
      await completeDemoPhone();
      toast.success("Nomor telepon terverifikasi.");
      setPhoneStep("idle");
      setPhoneCode("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memverifikasi telepon.");
    } finally {
      setPhoneBusy(false);
    }
  }

  async function resendEmailVerification() {
    const supabase = getBrowserSupabase();
    if (!supabase || !email) {
      toast.error("Email belum tersedia.");
      return;
    }
    const { error } = await supabase.auth.resend({ type: "signup", email });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Tautan verifikasi email dikirim. Cek inbox dan spam.");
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
                accept="image/*"
                hidden
                onChange={handleAvatar}
              />
              <div className="profile-name">{state.profile.name}</div>
              <div className="row gap-6 mt-4" style={{ justifyContent: "center" }}>
                <Badge variant="silver" icon="star-fill">
                  {state.profile.level}
                </Badge>
                {identityVerified ? (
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
                <Icon name="map-pin" className="icon--sm" /> Area aktif:{" "}
                {state.profile.area || "Belum diatur"}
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

          <div ref={editorRef} id="edit-profil">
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
          </div>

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
                          <span className="strong" style={{ fontSize: "0.8438rem" }}>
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
          <Card className="card--pad">
            <div className="card-head">
              <h2>Verifikasi &amp; kepercayaan</h2>
              <Badge
                variant={identityVerified ? "success" : "outline"}
                icon={identityVerified ? "check-circle" : "gpp-maybe"}
              >
                {identityVerified ? "Terverifikasi" : "Belum"}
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
              ) : isSupabaseConfigured() ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    toast.info(
                      "Verifikasi telepon butuh penyedia SMS. Untuk sekarang, verifikasi email di Pengaturan.",
                    )
                  }
                >
                  Info
                </Button>
              ) : phoneStep === "idle" ? (
                <Button variant="ghost" size="sm" onClick={() => setPhoneStep("code")}>
                  Verifikasi
                </Button>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setPhoneStep("idle")}>
                  Batal
                </Button>
              )}
            </div>
            {phoneStep === "code" ? (
              <div className="notice notice--info" style={{ marginBottom: 12 }}>
                <Icon name="shield-check" />
                <div className="grow">
                  <div className="s-title">Kode OTP demo: 246810</div>
                  <div className="row gap-8 mt-8">
                    <Input
                      value={phoneCode}
                      onChange={(event) => setPhoneCode(event.target.value)}
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6 digit"
                      aria-label="Kode OTP telepon"
                    />
                    <Button size="sm" onClick={verifyPhone} disabled={phoneBusy}>
                      {phoneBusy ? "Memproses…" : "Verifikasi"}
                    </Button>
                  </div>
                  <div className="tiny muted mt-4">
                    Mode demo menampilkan kode di layar. Produksi memakai SMS provider.
                  </div>
                </div>
              </div>
            ) : null}
            <div className="setting-row">
              <span className="s-ico">
                <Icon name="user" />
              </span>
              <div className="grow">
                <div className="s-title">Identitas (KTP)</div>
                <div className="s-sub">
                  {identityStatus === "verified"
                    ? "Terverifikasi"
                    : identityStatus === "pending"
                      ? "Sedang ditinjau"
                      : identityStatus === "rejected"
                        ? "Ditolak, coba lagi"
                        : "Belum diverifikasi"}
                </div>
              </div>
              {identityStatus === "verified" ? (
                <Badge variant="success">Aktif</Badge>
              ) : identityStatus === "pending" ? (
                <Badge variant="warning">Ditinjau</Badge>
              ) : (
                <Button variant="ghost" size="sm" onClick={startVerification} disabled={verifying}>
                  {verifying ? "Memuat…" : "Mulai"}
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
                  style={{ minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                  onClick={() => setTextSize(false)}
                >
                  Normal
                </button>
                <button
                  type="button"
                  className={largeText ? "is-active" : ""}
                  style={{ minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
                  onClick={() => setTextSize(true)}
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
                onClick={toggleNotifications}
              />
            </div>
            {email ? (
              <div className="setting-row">
                <span className="s-ico">
                  <Icon name="mail" />
                </span>
                <div className="grow">
                  <div className="s-title">Email</div>
                  <div className="s-sub">
                    {emailVerified ? `${email} · Terverifikasi` : `${email} · Belum terverifikasi`}
                  </div>
                </div>
                {emailVerified ? (
                  <Badge variant="success">Aktif</Badge>
                ) : (
                  <Button variant="ghost" size="sm" onClick={resendEmailVerification}>
                    Kirim ulang
                  </Button>
                )}
              </div>
            ) : null}
            <Link href="/kebijakan-privasi" className="setting-row">
              <span className="s-ico">
                <Icon name="lock" />
              </span>
              <div className="grow">
                <div className="s-title">Privasi &amp; keamanan</div>
                <div className="s-sub">Sesi, perangkat, data</div>
              </div>
              <Icon name="chevron-right" className="icon--sm" />
            </Link>
            <Link href="/bantuan" className="setting-row">
              <span className="s-ico">
                <Icon name="help" />
              </span>
              <div className="grow">
                <div className="s-title">Pusat bantuan</div>
                <div className="s-sub">Panduan &amp; kontak</div>
              </div>
              <Icon name="chevron-right" className="icon--sm" />
            </Link>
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
                <div className="s-sub">
                  {isSupabaseConfigured()
                    ? "Data akunmu tersimpan di server dan tidak bisa direset dari sini"
                    : "Kembalikan saldo, tugas, dan riwayat awal"}
                </div>
              </div>
              {isSupabaseConfigured() ? null : (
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
              )}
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
