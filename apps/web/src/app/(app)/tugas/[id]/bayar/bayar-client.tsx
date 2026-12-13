"use client";

import { Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";

type SnapPayOptions = {
  onSuccess?: (result: unknown) => void;
  onPending?: (result: unknown) => void;
  onError?: (result: unknown) => void;
  onClose?: () => void;
};

declare global {
  interface Window {
    snap?: { pay: (token: string, options: SnapPayOptions) => void };
  }
}

function loadSnap(snapJsUrl: string, clientKey: string) {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.snap) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = snapJsUrl;
    script.setAttribute("data-client-key", clientKey);
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Gagal memuat Midtrans Snap."));
    document.body.appendChild(script);
  });
}

export function BayarClient() {
  const params = useParams<{ id: string }>();
  const jobId = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { state, hydrated, getJob, refresh } = useDemo();
  const started = useRef(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<string | null>(null);
  const job = jobId ? getJob(jobId) : undefined;
  const clientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? "";

  useEffect(() => {
    if (!hydrated || !jobId || started.current) return;
    if (!job) return;
    if (job.role !== "requester" || job.status !== "awaiting_payment") {
      router.replace(`/tugas/${jobId}`);
      return;
    }
    started.current = true;
    void (async () => {
      try {
        const response = await fetch("/api/payments/create", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jobId }),
        });
        const data = (await response.json()) as {
          token?: string;
          orderId?: string;
          snapJsUrl?: string;
          mode?: string;
          error?: string;
        };
        if (!response.ok || !data.token) {
          throw new Error(data.error ?? "Gagal membuat pembayaran.");
        }
        setOrderId(data.orderId ?? null);
        setMode(data.mode ?? "sandbox");
        if (!data.snapJsUrl) throw new Error("Konfigurasi pembayaran tidak lengkap.");
        await loadSnap(data.snapJsUrl, clientKey);
        if (!window.snap) throw new Error("Midtrans Snap tidak tersedia.");
        window.snap.pay(data.token, {
          onSuccess: () => {
            void (async () => {
              try {
                if (data.orderId) {
                  await fetch(`/api/payments/status?orderId=${encodeURIComponent(data.orderId)}`);
                }
              } catch {
                // webhook mungkin belum jalan; refresh tetap dicoba
              }
              refresh();
              router.replace(`/tugas/${jobId}`);
            })();
          },
          onPending: () => {
            setPending(true);
            setBusy(false);
            refresh();
          },
          onError: () => {
            setError("Pembayaran gagal. Coba lagi.");
            setBusy(false);
          },
          onClose: () => {
            setBusy(false);
            setError("Jendela pembayaran ditutup sebelum selesai.");
          },
        });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Gagal memproses pembayaran.");
        setBusy(false);
      }
    })();
  }, [hydrated, jobId, job, router, refresh, clientKey]);

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href={`/tugas/${jobId}`} aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Bayar Tugas
            </div>
            <div className="topbar-sub">Dana masuk escrow setelah pembayaran lunas</div>
          </div>
        </div>
      </div>

      {mode && mode !== "production" ? (
        <div className="notice notice--warning mb-16" role="status">
          <Icon name="info" />
          <span>
            Mode uji coba (sandbox). Pembayaran disimulasikan dan{" "}
            <strong>tidak ada uang sungguhan</strong> yang diproses.
          </span>
        </div>
      ) : null}

      <Card className="card--pad" style={{ maxWidth: 480, margin: "0 auto" }}>
        <div className="row gap-12">
          <span
            className="job-icon"
            style={{ background: "var(--info-container)", color: "var(--info)" }}
          >
            <Icon name="wallet" />
          </span>
          <div className="grow">
            <div className="strong">{job?.title ?? "Tugas"}</div>
            <div className="tiny mt-2">
              {job ? formatRupiah(job.price) : "-"} • {state.profile.name}
            </div>
          </div>
        </div>

        {pending ? (
          <div className="notice notice--warning mt-16">
            <Icon name="clock" />
            <span>Pembayaran masih menunggu. Selesaikan untuk mengaktifkan tugas.</span>
          </div>
        ) : null}
        {error ? (
          <div className="notice notice--danger mt-16">
            <Icon name="warning" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="stack mt-16">
          <Button asChild variant="outline" block>
            <Link href={`/tugas/${jobId}`}>Kembali ke tugas</Link>
          </Button>
          {pending || error ? (
            <Button
              block
              disabled={busy || checking}
              onClick={() => {
                if (checking) return;
                void (async () => {
                  setChecking(true);
                  if (orderId) {
                    try {
                      const response = await fetch(
                        `/api/payments/status?orderId=${encodeURIComponent(orderId)}`,
                      );
                      const data = (await response.json()) as { status?: string };
                      if (data.status === "paid") {
                        refresh();
                        router.replace(`/tugas/${jobId}`);
                        return;
                      }
                    } catch {
                      // abaikan; user bisa coba ulang
                    }
                  }
                  setError(null);
                  setBusy(true);
                  started.current = false;
                  window.location.reload();
                })();
              }}
            >
              <Icon name="refresh" /> Cek / coba bayar lagi
            </Button>
          ) : null}
          {busy ? <p className="tiny center">Menyiapkan pembayaran…</p> : null}
        </div>
      </Card>
    </>
  );
}
