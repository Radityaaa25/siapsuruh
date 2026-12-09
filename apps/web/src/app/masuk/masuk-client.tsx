"use client";

import { Badge, Button, Field, Icon, Input } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/config";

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

export function MasukClient() {
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const router = useRouter();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();

    if (!supabase) {
      toast.success(mode === "masuk" ? "Berhasil masuk (demo)." : "Akun demo berhasil dibuat.");
      router.push("/beranda");
      return;
    }

    setBusy(true);
    try {
      if (mode === "masuk") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Berhasil masuk.");
        router.push("/beranda");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName, accepted_tos: true },
            emailRedirectTo: authCallbackUrl("/beranda"),
          },
        });
        if (error) throw error;
        if (data.session) {
          toast.success("Akun berhasil dibuat.");
          router.push("/beranda");
          router.refresh();
        } else {
          toast.success("Akun dibuat. Cek email untuk konfirmasi.");
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memproses akun.");
    } finally {
      setBusy(false);
    }
  }

  async function sendMagicLink() {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success("Magic link dikirim! Cek inbox atau folder spam (demo).");
      return;
    }
    if (!email) {
      toast.error("Isi email terlebih dahulu.");
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: authCallbackUrl("/beranda") },
    });
    if (error) toast.error(error.message);
    else toast.success("Magic link dikirim! Cek inbox atau folder spam.");
  }

  async function resetPassword() {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.success("Tautan reset dikirim ke emailmu (demo).");
      return;
    }
    if (!email) {
      toast.error("Isi email terlebih dahulu.");
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authCallbackUrl("/masuk"),
    });
    if (error) toast.error(error.message);
    else toast.success("Tautan reset dikirim. Cek inbox atau folder spam.");
  }

  async function signInWithGoogle() {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      toast.info("Login Google akan tersedia di fase berikutnya.");
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: authCallbackUrl("/beranda") },
    });
    if (error) toast.error(error.message);
  }

  return (
    <main className="page page--auth">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="mb-12"
        style={{ alignSelf: "flex-start" }}
      >
        <Link href="/">
          <Icon name="arrow-left" /> Kembali
        </Link>
      </Button>

      <div className="auth-logo">
        <span className="brand-mark">
          <Icon name="handshake" />
        </span>
        <h1 className="auth-title">Selamat datang di Siapsuruh</h1>
        <p className="auth-sub">Masuk atau buat akun cepat dalam 30 detik.</p>
      </div>

      <div className="segmented mb-20" role="tablist" aria-label="Pilih masuk atau daftar">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "masuk"}
          className={mode === "masuk" ? "is-active" : ""}
          onClick={() => setMode("masuk")}
        >
          Masuk
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "daftar"}
          className={mode === "daftar" ? "is-active" : ""}
          onClick={() => setMode("daftar")}
        >
          Daftar
        </button>
      </div>

      {mode === "masuk" ? (
        <section>
          <div className="card card--pad stack-lg">
            <Button
              variant="outline"
              className="btn--block"
              onClick={signInWithGoogle}
              disabled={busy}
            >
              <GoogleIcon />
              Lanjutkan dengan Google
            </Button>

            <div className="divider-label">atau pakai email</div>

            <form className="stack" onSubmit={submit}>
              <Field label="Email">
                <Input
                  icon="mail"
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </Field>
              <Field label="Kata sandi">
                <div className="input-group">
                  <Icon name="lock" />
                  <input
                    className="input"
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Minimal 8 karakter"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="icon-btn icon-btn--plain"
                    style={{
                      position: "absolute",
                      right: 2,
                      top: 2,
                      width: 44,
                      height: 44,
                      border: 0,
                    }}
                    aria-label="Tampilkan kata sandi"
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    <Icon name="eye" />
                  </button>
                </div>
              </Field>

              <div className="row--between">
                <label className="check-row" style={{ padding: 0 }}>
                  <input type="checkbox" /> Ingat saya
                </label>
                <button
                  type="button"
                  className="small strong"
                  style={{
                    color: "var(--primary-ink)",
                    border: 0,
                    background: "transparent",
                    padding: 0,
                  }}
                  onClick={resetPassword}
                >
                  Lupa sandi?
                </button>
              </div>

              <div
                className="card card--subtle card--pad row--between"
                style={{ boxShadow: "none" }}
              >
                <label className="check-row" style={{ padding: 0 }}>
                  <input type="checkbox" defaultChecked /> Verifikasi kamu bukan robot
                </label>
                <Badge variant="outline">Turnstile</Badge>
              </div>

              <Button type="submit" size="lg" block disabled={busy}>
                {busy ? "Memproses…" : "Masuk"}
              </Button>
              <Button variant="ghost" block onClick={sendMagicLink} disabled={busy}>
                <Icon name="mail" /> Kirim magic link ke email saya
              </Button>
            </form>
          </div>
        </section>
      ) : (
        <section>
          <div className="card card--pad stack-lg">
            <Button
              variant="outline"
              className="btn--block"
              onClick={signInWithGoogle}
              disabled={busy}
            >
              <GoogleIcon />
              Daftar dengan Google
            </Button>

            <div className="divider-label">atau pakai email</div>

            <form className="stack" onSubmit={submit}>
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
                    <Icon name="info" /> Gunakan kombinasi huruf dan angka.
                  </>
                }
              >
                <Input
                  icon="lock"
                  id="password2"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Minimal 8 karakter"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </Field>

              <div
                className="card card--subtle card--pad row--between"
                style={{ boxShadow: "none" }}
              >
                <label className="check-row" style={{ padding: 0 }}>
                  <input type="checkbox" defaultChecked /> Verifikasi kamu bukan robot
                </label>
                <Badge variant="outline">Turnstile</Badge>
              </div>

              <label className="check-row">
                <input type="checkbox" required /> Saya menyetujui{" "}
                <Link
                  href="/kebijakan-privasi"
                  style={{ color: "var(--primary-ink)", fontWeight: 600 }}
                >
                  Kebijakan Privasi
                </Link>{" "}
                dan{" "}
                <Link href="/syarat" style={{ color: "var(--primary-ink)", fontWeight: 600 }}>
                  Syarat Layanan
                </Link>
                .
              </label>
              <label className="check-row">
                <input type="checkbox" required /> Saya berusia 18 tahun atau lebih.
              </label>

              <Button type="submit" size="lg" block disabled={busy}>
                {busy ? "Memproses…" : "Buat Akun Siapsuruh"}
              </Button>
            </form>

            <div className="notice notice--info">
              <Icon name="info" />
              <span>Kami tidak pernah meminta kode OTP, PIN, atau akses rekening lewat chat.</span>
            </div>
          </div>
        </section>
      )}

      <p className="legal-links mt-20">
        Dengan melanjutkan, kamu menyetujui <Link href="/syarat">Syarat Layanan</Link> dan{" "}
        <Link href="/kebijakan-privasi">Kebijakan Privasi</Link>.
      </p>
    </main>
  );
}
