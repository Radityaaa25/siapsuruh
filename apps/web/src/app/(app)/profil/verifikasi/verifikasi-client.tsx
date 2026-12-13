"use client";

import { Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";

export function VerifikasiClient() {
  const { refresh, completeDemoIdentity } = useDemo();
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSessionId(params.get("session"));
    setReady(true);
  }, []);

  async function complete() {
    if (!sessionId || sessionId === "demo") {
      setBusy(true);
      try {
        await completeDemoIdentity();
        toast.success("Identitas demo terverifikasi.");
        setDone(true);
        router.push("/profil");
      } catch (error) {
        toast.error(errorMessage(error));
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/identity/mock/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !json.ok) throw new Error(json.error ?? "Verifikasi gagal.");
      toast.success("Identitas terverifikasi.");
      refresh();
      setDone(true);
      router.push("/profil");
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <Link className="icon-btn" href="/profil" aria-label="Kembali">
          <Icon name="arrow-left" />
        </Link>
        <div>
          <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
            Verifikasi Identitas
          </div>
          <div className="topbar-sub">Simulasi mode pengembangan</div>
        </div>
      </div>

      <Card className="card--pad-lg center">
        <span className="empty-icon" style={{ margin: "0 auto 8px" }}>
          <Icon name="gpp-maybe" />
        </span>
        <h1 style={{ fontSize: "1.3125rem" }}>Verifikasi KTP + wajah</h1>
        <p className="muted small mt-8" style={{ maxWidth: 420, margin: "8px auto 0" }}>
          Di mode produksi, halaman ini digantikan vendor eKYC berlisensi (NIK + liveness). Aplikasi
          hanya menyimpan status dan referensi — bukan foto dokumenmu.
        </p>

        {!ready ? null : sessionId ? (
          <Button size="lg" className="mt-16" disabled={busy || done} onClick={complete}>
            <Icon name="check-circle" /> {busy ? "Memproses…" : "Selesaikan verifikasi"}
          </Button>
        ) : (
          <div className="notice notice--warning mt-16" role="alert">
            <Icon name="warning" />
            <span>Sesi verifikasi tidak ditemukan. Mulai ulang dari halaman Profil.</span>
          </div>
        )}

        <p className="tiny muted mt-12">
          Data pribadi dilindungi. Verifikasi bersifat opsional sampai fitur diaktifkan admin.
        </p>
      </Card>
    </>
  );
}
