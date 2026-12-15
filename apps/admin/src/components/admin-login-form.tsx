"use client";

import { isSupabaseConfigured } from "@siapsuruh/db";
import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Turnstile } from "@/components/turnstile";
import { getAdminBrowserSupabase } from "@/lib/supabase/browser";
import { generateTotp, loadTotpSecret, saveTotpSecret } from "@/lib/totp";

type LoginStep = "credentials" | "enroll" | "verify";
type AdminBrowserClient = ReturnType<typeof getAdminBrowserSupabase>;

// Mode demo MFA: aktif secara default supaya kode OTP selalu tampil di layar
// tanpa aplikasi autentikator. Set env NEXT_PUBLIC_ADMIN_MFA_DEMO=0 untuk
// mematikan (dan kembali ke TOTP normal) di produksi.
const DEMO_MFA = process.env.NEXT_PUBLIC_ADMIN_MFA_DEMO !== "0";

const INITIAL_ERRORS: Record<string, string> = {
  access: "Akses admin tidak dapat diverifikasi. Coba lagi.",
  callback: "Login eksternal gagal. Coba masuk kembali.",
  config: "Konfigurasi Supabase admin belum lengkap.",
  mfa: "Status MFA tidak dapat diperiksa. Coba masuk kembali.",
  session: "Sesi tidak dapat diverifikasi. Silakan masuk kembali.",
  signout: "Tidak dapat mengakhiri sesi dengan aman. Coba lagi.",
};

function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Terjadi kesalahan yang tidak diketahui. Silakan coba lagi.";
}

function initialErrorText(error: string | null) {
  return error ? (INITIAL_ERRORS[error] ?? "Login tidak berhasil. Silakan coba lagi.") : null;
}

export function AdminLoginForm({
  initialError,
  mfaRequired,
  signedOut,
}: {
  initialError: string | null;
  mfaRequired: boolean;
  signedOut: boolean;
}) {
  const router = useRouter();
  const clientRef = useRef<AdminBrowserClient | null>(null);
  const resumeStartedRef = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<LoginStep>("credentials");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [deviceSecret, setDeviceSecret] = useState<string | null>(null);
  const [deviceCode, setDeviceCode] = useState("");
  const [deviceSeconds, setDeviceSeconds] = useState(30);
  const lastAutoCodeRef = useRef("");
  const [aalLevel, setAalLevel] = useState<string>("aal1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => initialErrorText(initialError));
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaNonce, setCaptchaNonce] = useState(0);
  const configured = isSupabaseConfigured();
  const turnstileKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;

  const getClient = useCallback(() => {
    if (!isSupabaseConfigured()) {
      throw new Error(INITIAL_ERRORS.config);
    }

    clientRef.current ??= getAdminBrowserSupabase();
    return clientRef.current;
  }, []);

  const prepareAdminSession = useCallback(
    async (client: AdminBrowserClient, userId: string) => {
      const { data: role, error: roleError } = await client
        .from("admin_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();

      if (roleError) throw new Error(INITIAL_ERRORS.access);
      if (!role) {
        const { error: signOutError } = await client.auth.signOut();
        if (signOutError) throw signOutError;
        throw new Error("Akun ini tidak memiliki akses admin. Hubungi administrator.");
      }

      const { data: assurance, error: assuranceError } =
        await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;

      setAalLevel(assurance.currentLevel ?? "aal1");
      if (assurance.currentLevel === "aal2") {
        router.replace("/");
        router.refresh();
        return;
      }

      const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
      if (factorsError) throw factorsError;

      const verifiedFactor = factors.totp[0];
      if (verifiedFactor && !DEMO_MFA) {
        setFactorId(verifiedFactor.id);
        setSecret("");
        setDeviceSecret(loadTotpSecret(verifiedFactor.id));
        setStep("verify");
        setCode("");
        return;
      }

      for (const factor of factors.all) {
        if (factor.factor_type === "totp" && factor.status === "unverified") {
          const { error: unenrollError } = await client.auth.mfa.unenroll({
            factorId: factor.id,
          });
          if (unenrollError) throw unenrollError;
        }
      }

      const { data: enrollment, error: enrollmentError } = await client.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: DEMO_MFA ? `Siapsuruh Admin ${Date.now()}` : "Siapsuruh Admin",
        issuer: "Siapsuruh Admin",
      });

      if (enrollmentError) throw enrollmentError;

      setFactorId(enrollment.id);
      setQrCode(enrollment.totp.qr_code);
      setSecret(enrollment.totp.secret);
      saveTotpSecret(enrollment.id, enrollment.totp.secret);
      setDeviceSecret(enrollment.totp.secret);
      setCode("");
      setStep("enroll");
    },
    [router],
  );

  useEffect(() => {
    if (!mfaRequired || resumeStartedRef.current) return;
    resumeStartedRef.current = true;

    let active = true;
    async function resumeMfa() {
      setBusy(true);
      setError(null);
      try {
        const client = getClient();
        const {
          data: { user },
          error: userError,
        } = await client.auth.getUser();

        if (userError?.name === "AuthSessionMissingError") {
          setError("Sesi login tidak ditemukan. Silakan masuk kembali.");
          return;
        }
        if (userError) throw userError;
        if (!user) {
          setError("Sesi login tidak ditemukan. Silakan masuk kembali.");
          return;
        }

        await prepareAdminSession(client, user.id);
      } catch (caught) {
        if (active) setError(errorText(caught));
      } finally {
        if (active) setBusy(false);
      }
    }

    void resumeMfa();
    return () => {
      active = false;
    };
  }, [getClient, mfaRequired, prepareAdminSession]);

  useEffect(() => {
    if (!deviceSecret) {
      setDeviceCode("");
      return;
    }
    const secretValue = deviceSecret;
    let active = true;
    async function refresh() {
      try {
        const next = await generateTotp(secretValue);
        if (!active) return;
        setDeviceCode(next);
        setDeviceSeconds(30 - (Math.floor(Date.now() / 1000) % 30));
      } catch {
        if (active) setDeviceCode("");
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [deviceSecret]);

  useEffect(() => {
    if (!deviceCode) return;
    setCode((current) =>
      current === "" || current === lastAutoCodeRef.current ? deviceCode : current,
    );
    lastAutoCodeRef.current = deviceCode;
  }, [deviceCode]);

  async function handlePasswordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (turnstileKey && !captchaToken) {
      setError("Selesaikan verifikasi captcha terlebih dahulu.");
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const client = getClient();
      const { data, error: signInError } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: captchaToken ? { captchaToken } : undefined,
      });

      if (signInError) throw signInError;
      await prepareAdminSession(client, data.user.id);
    } catch (caught) {
      const text = errorText(caught);
      setError(text);
      if (turnstileKey) {
        setCaptchaToken(null);
        setCaptchaNonce((value) => value + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setBusy(true);
    setError(null);

    try {
      const client = getClient();
      const { error: signInError } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });

      if (signInError) throw signInError;
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  async function handleMfaVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(normalizedCode)) {
      setError("Masukkan kode autentikator 6 digit.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const client = getClient();
      const { error: verifyError } = await client.auth.mfa.challengeAndVerify({
        factorId,
        code: normalizedCode,
      });
      if (verifyError) throw verifyError;

      if (DEMO_MFA) {
        // Sekarang sesi sudah aal2, jadi factor lama boleh dihapus agar tidak menumpuk.
        const { data: allFactors } = await client.auth.mfa.listFactors();
        for (const factor of allFactors?.totp ?? []) {
          if (factor.id !== factorId) {
            await client.auth.mfa.unenroll({ factorId: factor.id });
          }
        }
      }

      const { data: assurance, error: assuranceError } =
        await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) throw assuranceError;
      setAalLevel(assurance.currentLevel ?? "aal1");
      if (assurance.currentLevel !== "aal2") {
        throw new Error("Verifikasi MFA belum mencapai level aal2.");
      }

      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="col" style={{ maxWidth: 480, margin: "48px auto", padding: "0 16px" }}>
      <div className="row gap-10 mb-16">
        <span className="brand-mark">
          <Icon name="shield" />
        </span>
        <div>
          <div className="strong">Siapsuruh Admin</div>
          <div className="tiny">Masuk khusus moderator dan administrator</div>
        </div>
      </div>

      <Card className="card--pad-lg">
        <div className="row--between mb-16">
          <div>
            <h1 className="strong">
              {step === "credentials"
                ? "Masuk ke panel"
                : step === "enroll"
                  ? "Aktifkan MFA"
                  : "Verifikasi MFA"}
            </h1>
            <p className="tiny mt-4">
              {step === "credentials"
                ? "Gunakan akun yang sudah diberi peran admin."
                : "Akses panel memerlukan autentikator TOTP dan sesi aal2."}
            </p>
          </div>
          {step !== "credentials" ? (
            <Badge variant={aalLevel === "aal2" ? "success" : "warning"} icon="lock">
              {aalLevel}
            </Badge>
          ) : null}
        </div>

        {!configured ? (
          <div className="card card--subtle card--pad small" role="alert">
            Konfigurasi Supabase admin belum lengkap. Isi URL dan publishable key pada
            <code> apps/admin/.env.local </code>
            lalu jalankan ulang aplikasi.
          </div>
        ) : null}

        {signedOut ? (
          <div className="card card--subtle card--pad small mb-12" role="status">
            Kamu sudah keluar dari panel admin.
          </div>
        ) : null}

        {DEMO_MFA ? (
          <div className="card card--subtle card--pad small mb-12" role="status">
            Mode demo MFA aktif: factor TOTP akan di-reset dan kode OTP ditampilkan langsung di
            layar ini.
          </div>
        ) : null}

        {error ? (
          <div className="card card--subtle card--pad small mb-12" role="alert">
            {error}
          </div>
        ) : null}

        {step === "credentials" ? (
          <div className="col gap-12">
            <form className="col gap-12" onSubmit={handlePasswordSignIn}>
              <label className="field">
                <span className="label">Email</span>
                <input
                  className="input"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={busy || !configured}
                />
              </label>
              <label className="field">
                <span className="label">Kata sandi</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy || !configured}
                />
              </label>
              {turnstileKey ? (
                <Turnstile key={captchaNonce} siteKey={turnstileKey} onToken={setCaptchaToken} />
              ) : null}
              <Button type="submit" block disabled={busy || !configured}>
                {busy ? "Memeriksa..." : "Masuk"}
              </Button>
            </form>

            <div className="row gap-8">
              <span className="divider grow" />
              <span className="tiny">atau</span>
              <span className="divider grow" />
            </div>

            <Button
              type="button"
              variant="outline"
              block
              disabled={busy || !configured}
              onClick={handleGoogleSignIn}
            >
              Masuk dengan Google
            </Button>
          </div>
        ) : (
          <form className="col gap-12" onSubmit={handleMfaVerify}>
            {step === "enroll" ? (
              <div className="col gap-10">
                <p className="small">
                  Pindai QR dengan aplikasi autentikator. Jika tidak punya aplikasi, pakai kode OTP
                  otomatis di bawah (disimpan di browser ini).
                </p>
                {qrCode ? (
                  // biome-ignore lint/performance/noImgElement: QR Supabase sudah berupa data URL SVG.
                  <img
                    src={qrCode}
                    alt="QR code untuk menyiapkan autentikator TOTP"
                    width={192}
                    height={192}
                    style={{ alignSelf: "center", background: "#fff", padding: 8 }}
                  />
                ) : null}
                <div className="field">
                  <span className="label">Secret TOTP</span>
                  <code className="card card--subtle card--pad mono small">{secret}</code>
                </div>
              </div>
            ) : (
              <p className="small">
                Masukkan kode terbaru dari aplikasi autentikator yang terdaftar.
              </p>
            )}

            {deviceSecret && deviceCode ? (
              <div className="card card--subtle card--pad small">
                <div className="row--between gap-8">
                  <span>
                    Kode OTP perangkat ini: <strong className="mono">{deviceCode}</strong>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setCode(deviceCode)}
                  >
                    Pakai kode
                  </Button>
                </div>
                <p className="tiny mt-4">
                  Dihitung otomatis di browser ini (berlaku ±{deviceSeconds} detik). Tidak perlu
                  aplikasi autentikator tambahan.
                </p>
              </div>
            ) : step === "verify" ? (
              <p className="tiny">
                Belum ada kode tersimpan di perangkat ini. Masukkan kode dari aplikasi autentikator.
                Untuk memakai kode otomatis di browser ini, reset factor MFA lalu enroll ulang di
                sini.
              </p>
            ) : null}

            <label className="field">
              <span className="label">Kode 6 digit</span>
              <input
                className="input mono"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={busy}
              />
            </label>
            <Button type="submit" block disabled={busy}>
              {busy ? "Memverifikasi..." : "Verifikasi dan lanjut"}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
