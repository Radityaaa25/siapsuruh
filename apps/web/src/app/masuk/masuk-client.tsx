"use client";

import { Button, Field, Icon, Input } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Turnstile } from "@/components/turnstile";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl, getTurnstileSiteKey, safeNextPath } from "@/lib/supabase/config";

type Mode = "masuk" | "daftar" | "reset";
type ResetSession = "checking" | "ready" | "missing";

const MIN_PASSWORD = 8;

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"
      />
      <path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-3.8V7.6H3.1a10 10 0 0 0 0 8.9L6.4 14Z" />
      <path
        fill="#EA4335"
        d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.6l3.3 2.6C7.2 7.9 9.4 6.1 12 6.1Z"
      />
    </svg>
  );
}

function friendlyAuthError(error: unknown, mode: Mode): string {
  const raw = error instanceof Error ? error.message : "";
  const message = raw.toLowerCase();
  if (message.includes("invalid login credentials")) return "Email atau kata sandi salah.";
  if (message.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Cek inbox atau minta tautan baru.";
  }
  if (message.includes("user already registered")) {
    return "Email ini sudah terdaftar. Coba masuk.";
  }
  if (message.includes("password should be")) {
    return `Kata sandi terlalu lemah. Gunakan minimal ${MIN_PASSWORD} karakter.`;
  }
  if (message.includes("rate limit") || message.includes("too many")) {
    return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  }
  if (message.includes("captcha")) {
    return "Verifikasi keamanan gagal. Selesaikan ulang lalu coba lagi.";
  }
  if (message.includes("provider is not enabled")) {
    return "Login Google belum aktif. Gunakan email dan kata sandi dulu.";
  }
  if (mode === "reset") return "Gagal memperbarui kata sandi. Minta tautan reset baru.";
  return raw || "Gagal memproses. Coba lagi.";
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  show,
  onToggle,
  minLength,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  show: boolean;
  onToggle: () => void;
  minLength?: number;
  invalid?: boolean;
}) {
  return (
    <div className="input-group input-group--action">
      <Icon name="lock" />
      <input
        className="input"
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        minLength={minLength}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
        required
      />
      <button
        type="button"
        className="auth-eye"
        aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        aria-pressed={show}
        onClick={onToggle}
      >
        <Icon name={show ? "eye-off" : "eye"} />
      </button>
    </div>
  );
}

export function MasukClient({
  next,
  initialMode = "masuk",
  initialError = null,
}: {
  next?: string;
  initialMode?: Mode;
  initialError?: string | null;
}) {
  const redirectTo = safeNextPath(next);
  const turnstileKey = getTurnstileSiteKey();

  const [mode, setMode] = useState<Mode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError ? "Tautan tidak valid atau sudah kedaluwarsa. Coba lagi." : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [adult, setAdult] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const [resetSession, setResetSession] = useState<ResetSession>("checking");
  const router = useRouter();

  useEffect(() => {
    if (mode !== "reset") return;
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setResetSession("ready");
      return;
    }
    let active = true;
    setResetSession("checking");
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (active) setResetSession(data.user ? "ready" : "missing");
    })();
    return () => {
      active = false;
    };
  }, [mode]);

  function changeMode(nextMode: "masuk" | "daftar") {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setCaptchaToken(null);
    setCaptchaNonce((value) => value + 1);
  }

  function resetCaptcha() {
    setCaptchaToken(null);
    setCaptchaNonce((value) => value + 1);
  }

  function requireCaptcha(): boolean {
    if (turnstileKey && !captchaToken) {
      setError("Selesaikan verifikasi keamanan terlebih dahulu.");
      return false;
    }
    return true;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "daftar") {
      if (fullName.trim().length < 2) {
        setError("Nama lengkap minimal 2 karakter.");
        return;
      }
      if (password.length < MIN_PASSWORD) {
        setError(`Kata sandi minimal ${MIN_PASSWORD} karakter.`);
        return;
      }
      if (password !== confirmPassword) {
        setError("Konfirmasi kata sandi belum sama.");
        return;
      }
      if (!agreed || !adult) {
        setError("Setujui syarat layanan dan konfirmasi usia 18+.");
        return;
      }
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success(mode === "masuk" ? "Berhasil masuk (demo)." : "Akun demo berhasil dibuat.");
      router.push(redirectTo);
      return;
    }

    if (!requireCaptcha()) return;

    setBusy(true);
    try {
      if (mode === "masuk") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: captchaToken ? { captchaToken } : undefined,
        });
        if (signInError) throw signInError;
        toast.success("Berhasil masuk.");
        router.replace(redirectTo);
        router.refresh();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim(), accepted_tos: true },
            emailRedirectTo: authCallbackUrl(redirectTo),
            captchaToken: captchaToken ?? undefined,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          toast.success("Akun berhasil dibuat.");
          router.replace(redirectTo);
          router.refresh();
        } else {
          setNotice("Akun dibuat. Cek email untuk konfirmasi sebelum masuk.");
          setMode("masuk");
          setPassword("");
          setConfirmPassword("");
        }
      }
    } catch (submitError) {
      setError(friendlyAuthError(submitError, mode));
      resetCaptcha();
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (password.length < MIN_PASSWORD) {
      setError(`Kata sandi minimal ${MIN_PASSWORD} karakter.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi belum sama.");
      return;
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success("Kata sandi diperbarui (demo).");
      router.replace(redirectTo);
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      toast.success("Kata sandi berhasil diperbarui.");
      router.replace(redirectTo);
      router.refresh();
    } catch (updateFailure) {
      setError(friendlyAuthError(updateFailure, "reset"));
    } finally {
      setBusy(false);
    }
  }

  async function sendMagicLink() {
    setError(null);
    setNotice(null);
    if (!email) {
      setError("Isi email terlebih dahulu.");
      return;
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success("Magic link dikirim! Cek inbox atau folder spam (demo).");
      return;
    }
    if (!requireCaptcha()) return;

    setBusy(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: authCallbackUrl(redirectTo),
          shouldCreateUser: false,
          captchaToken: captchaToken ?? undefined,
        },
      });
      if (otpError) {
        const text = otpError.message.toLowerCase();
        if (text.includes("rate limit") || text.includes("captcha") || text.includes("too many")) {
          setError(friendlyAuthError(otpError, mode));
        }
      }
      setNotice("Kalau email terdaftar, tautan masuk sudah dikirim. Cek inbox dan folder spam.");
      resetCaptcha();
    } catch (otpFailure) {
      setError(friendlyAuthError(otpFailure, mode));
      resetCaptcha();
    } finally {
      setBusy(false);
    }
  }

  async function sendResetLink() {
    setError(null);
    setNotice(null);
    if (!email) {
      setError("Isi email terlebih dahulu.");
      return;
    }

    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success("Tautan reset dikirim ke emailmu (demo).");
      return;
    }
    if (!requireCaptcha()) return;

    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: authCallbackUrl("/masuk?mode=reset"),
        captchaToken: captchaToken ?? undefined,
      });
      if (resetError) {
        const text = resetError.message.toLowerCase();
        if (text.includes("rate limit") || text.includes("captcha") || text.includes("too many")) {
          setError(friendlyAuthError(resetError, mode));
        }
      }
      setNotice("Kalau email terdaftar, tautan reset sudah dikirim. Cek inbox dan folder spam.");
      resetCaptcha();
    } catch (resetFailure) {
      setError(friendlyAuthError(resetFailure, mode));
      resetCaptcha();
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError(null);
    setNotice(null);
    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.info("Login Google akan tersedia setelah konfigurasi Supabase.");
      return;
    }
    setBusy(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: authCallbackUrl(redirectTo) },
    });
    if (oauthError) {
      setError(friendlyAuthError(oauthError, mode));
      setBusy(false);
    }
  }

  const isReset = mode === "reset";
  const title = isReset
    ? "Buat kata sandi baru"
    : mode === "daftar"
      ? "Gabung ke Siapsuruh"
      : "Selamat datang kembali";
  const subtitle = isReset
    ? "Gunakan kata sandi baru yang kuat dan mudah kamu ingat."
    : mode === "daftar"
      ? "Buat akun dalam 30 detik, tanpa ribet."
      : "Masuk untuk lanjut cari bantuan atau ambil tugas.";

  return (
    <main className="auth-screen">
      <div className="auth-glow" aria-hidden="true" />
      <div className="auth-inner">
        <div className="auth-hero">
          <div className="auth-topbar">
            <Link className="auth-back" href="/onboarding" aria-label="Kembali ke onboarding">
              <Icon name="arrow-left" />
            </Link>
            <span className="auth-pill">
              <Icon name="shield-check" /> Aman & terenkripsi
            </span>
          </div>

          <div className="auth-devices" aria-hidden="true">
            <div className="dv-laptop">
              <div className="dv-laptop-screen">
                <div className="dv-app">
                  <div className="dv-side">
                    <span className="dv-brand">
                      Siap<span>suruh</span>
                    </span>
                    <span className="dv-nav is-active">
                      <Icon name="home" /> Beranda
                    </span>
                    <span className="dv-nav">
                      <Icon name="map" /> Peta
                    </span>
                    <span className="dv-nav">
                      <Icon name="clipboard" /> Tugasku
                    </span>
                    <span className="dv-nav">
                      <Icon name="wallet" /> Dompet
                    </span>
                  </div>
                  <div className="dv-main">
                    <div className="dv-topbar">
                      <div className="dv-topbar-text">
                        <strong>Halo, Rani</strong>
                        <small>Dago · radius 1 km</small>
                      </div>
                      <span className="dv-balance">Rp120.000</span>
                    </div>
                    <div className="dv-hero-block">
                      <span className="dv-hero-eyebrow">
                        <span className="dv-live" /> Peluang hari ini
                      </span>
                      <strong>3 tugas menunggu di sekitarmu</strong>
                    </div>
                    <div className="dv-card">
                      <span className="dv-ico tint-teal">
                        <Icon name="package" />
                      </span>
                      <div className="dv-card-lines">
                        <strong>Angkat barang</strong>
                        <small>3 kg · 1,2 km</small>
                      </div>
                      <span className="dv-price">Rp35.000</span>
                    </div>
                    <div className="dv-card">
                      <span className="dv-ico tint-amber">
                        <Icon name="shopping-bag" />
                      </span>
                      <div className="dv-card-lines">
                        <strong>Antri &amp; belanja</strong>
                        <small>Sayur · 2 km</small>
                      </div>
                      <span className="dv-price">Rp25.000</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="dv-laptop-base" />
            </div>

            <div className="dv-phone">
              <span className="dv-phone-notch" />
              <div className="dv-phone-screen">
                <div className="dv-phone-top">
                  <span className="dv-phone-brand">
                    Siap<span>suruh</span>
                  </span>
                  <div className="dv-phone-greet">
                    <strong>Halo, Rani</strong>
                    <small>Rp120.000</small>
                  </div>
                </div>
                <div className="dv-phone-hero">3 tugas di sekitarmu</div>
                <div className="dv-phone-card">
                  <span className="dv-phone-ico tint-teal">
                    <Icon name="package" />
                  </span>
                  <div>
                    <strong>Angkat barang</strong>
                    <small>Rp35.000</small>
                  </div>
                </div>
                <div className="dv-phone-card">
                  <span className="dv-phone-ico tint-amber">
                    <Icon name="shopping-bag" />
                  </span>
                  <div>
                    <strong>Antri &amp; belanja</strong>
                    <small>Rp25.000</small>
                  </div>
                </div>
                <div className="dv-phone-bnav">
                  <Icon name="home" />
                  <Icon name="map" />
                  <span className="dv-phone-plus">
                    <Icon name="plus" />
                  </span>
                  <Icon name="clipboard" />
                  <Icon name="user" />
                </div>
              </div>
            </div>
          </div>

          <div className="auth-brand">
            <div className="auth-brand-row">
              <span className="brand-mark">
                <Icon name="handshake" />
              </span>
              <span className="auth-wordmark">
                <span>Siap</span>suruh
              </span>
            </div>
            <h1 className="auth-title">{title}</h1>
            <p className="auth-sub">{subtitle}</p>
          </div>
        </div>

        <div className="auth-panel">
          <div className="auth-card">
            {!isReset ? (
              <div
                className="segmented auth-segmented"
                role="tablist"
                aria-label="Pilih masuk atau daftar"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "masuk"}
                  className={mode === "masuk" ? "is-active" : ""}
                  onClick={() => changeMode("masuk")}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "daftar"}
                  className={mode === "daftar" ? "is-active" : ""}
                  onClick={() => changeMode("daftar")}
                >
                  Daftar
                </button>
              </div>
            ) : null}

            {error ? (
              <div className="notice notice--danger auth-notice" role="alert">
                <Icon name="warning" />
                <span>{error}</span>
              </div>
            ) : null}
            {notice ? (
              <div className="notice notice--success auth-notice" role="status">
                <Icon name="check-circle" />
                <span>{notice}</span>
              </div>
            ) : null}

            {isReset ? (
              <form className="auth-form" onSubmit={submitReset}>
                {resetSession === "missing" ? (
                  <div className="notice notice--warning" role="alert">
                    <Icon name="info" />
                    <span>
                      Sesi reset tidak ditemukan atau sudah kedaluwarsa. Minta tautan baru dulu.
                    </span>
                  </div>
                ) : null}

                <Field
                  label="Kata sandi baru"
                  hint={
                    <>
                      <Icon name="info" /> Minimal 8 karakter.
                    </>
                  }
                >
                  <PasswordInput
                    id="new-password"
                    value={password}
                    onChange={setPassword}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    minLength={MIN_PASSWORD}
                    show={showPassword}
                    onToggle={() => setShowPassword((value) => !value)}
                  />
                </Field>

                <Field label="Ulangi kata sandi baru">
                  <PasswordInput
                    id="confirm-new-password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    minLength={MIN_PASSWORD}
                    show={showConfirm}
                    onToggle={() => setShowConfirm((value) => !value)}
                  />
                </Field>

                {turnstileKey ? (
                  <Turnstile key={captchaNonce} siteKey={turnstileKey} onToken={setCaptchaToken} />
                ) : null}

                <Button
                  type="submit"
                  size="lg"
                  block
                  className="auth-submit"
                  disabled={busy || resetSession !== "ready"}
                >
                  {busy ? (
                    <>
                      <span className="spinner" /> Menyimpan…
                    </>
                  ) : (
                    "Simpan kata sandi"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  block
                  onClick={() => changeMode("masuk")}
                  disabled={busy}
                >
                  Kembali ke halaman masuk
                </Button>
              </form>
            ) : mode === "masuk" ? (
              <form className="auth-form" onSubmit={submit}>
                <Field label="Email">
                  <Input
                    icon="mail"
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="nama@email.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </Field>

                <Field
                  label={
                    <span className="auth-label-row">
                      <span>Kata sandi</span>
                      <button
                        type="button"
                        className="auth-link"
                        onClick={sendResetLink}
                        disabled={busy}
                      >
                        Lupa kata sandi?
                      </button>
                    </span>
                  }
                >
                  <PasswordInput
                    id="password"
                    value={password}
                    onChange={setPassword}
                    autoComplete="current-password"
                    placeholder="Kata sandi kamu"
                    show={showPassword}
                    onToggle={() => setShowPassword((value) => !value)}
                  />
                </Field>

                {turnstileKey ? (
                  <Turnstile key={captchaNonce} siteKey={turnstileKey} onToken={setCaptchaToken} />
                ) : null}

                <Button type="submit" size="lg" block className="auth-submit" disabled={busy}>
                  {busy ? (
                    <>
                      <span className="spinner" /> Memproses…
                    </>
                  ) : (
                    "Masuk"
                  )}
                </Button>

                <div className="divider-label">atau lanjutkan dengan</div>
                <Button
                  type="button"
                  variant="outline"
                  className="btn--block auth-google"
                  onClick={signInWithGoogle}
                  disabled={busy}
                >
                  <GoogleIcon />
                  Lanjutkan dengan Google
                </Button>

                <p className="auth-alt">
                  Atau{" "}
                  <button
                    type="button"
                    className="auth-link"
                    onClick={sendMagicLink}
                    disabled={busy}
                  >
                    kirim magic link ke email
                  </button>
                </p>
              </form>
            ) : (
              <form className="auth-form" onSubmit={submit}>
                <Field label="Nama lengkap">
                  <Input
                    icon="user"
                    id="fullname"
                    autoComplete="name"
                    placeholder="Contoh: Rani Putri"
                    minLength={2}
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    required
                  />
                </Field>

                <Field label="Email">
                  <Input
                    icon="mail"
                    id="email2"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="nama@email.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </Field>

                <Field
                  label="Kata sandi"
                  hint={
                    <>
                      <Icon name="info" /> Minimal 8 karakter, campur huruf & angka.
                    </>
                  }
                >
                  <PasswordInput
                    id="password2"
                    value={password}
                    onChange={setPassword}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    minLength={MIN_PASSWORD}
                    show={showPassword}
                    onToggle={() => setShowPassword((value) => !value)}
                  />
                </Field>

                <Field label="Ulangi kata sandi">
                  <PasswordInput
                    id="confirm-password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    minLength={MIN_PASSWORD}
                    show={showConfirm}
                    onToggle={() => setShowConfirm((value) => !value)}
                  />
                </Field>

                {turnstileKey ? (
                  <Turnstile key={captchaNonce} siteKey={turnstileKey} onToken={setCaptchaToken} />
                ) : null}

                <label className="check-row auth-check">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(event) => setAgreed(event.target.checked)}
                    required
                  />
                  <span>
                    Saya menyetujui{" "}
                    <Link href="/kebijakan-privasi" className="auth-inline-link">
                      Kebijakan Privasi
                    </Link>{" "}
                    dan{" "}
                    <Link href="/syarat" className="auth-inline-link">
                      Syarat Layanan
                    </Link>
                    .
                  </span>
                </label>
                <label className="check-row auth-check">
                  <input
                    type="checkbox"
                    checked={adult}
                    onChange={(event) => setAdult(event.target.checked)}
                    required
                  />
                  <span>Saya berusia 18 tahun atau lebih.</span>
                </label>

                <Button type="submit" size="lg" block className="auth-submit" disabled={busy}>
                  {busy ? (
                    <>
                      <span className="spinner" /> Membuat akun…
                    </>
                  ) : (
                    "Buat Akun Siapsuruh"
                  )}
                </Button>

                <div className="divider-label">atau daftar dengan</div>
                <Button
                  type="button"
                  variant="outline"
                  className="btn--block auth-google"
                  onClick={signInWithGoogle}
                  disabled={busy}
                >
                  <GoogleIcon />
                  Daftar dengan Google
                </Button>

                <div className="notice notice--info">
                  <Icon name="shield" />
                  <span>
                    Kami tidak pernah meminta kode OTP, PIN, atau akses rekening lewat chat.
                  </span>
                </div>
              </form>
            )}
          </div>

          <p className="legal-links">
            Dengan lanjut, kamu setuju <Link href="/syarat">Syarat</Link> &{" "}
            <Link href="/kebijakan-privasi">Privasi</Link>.
          </p>
        </div>
      </div>
    </main>
  );
}
