"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useUserLocation } from "@/lib/use-user-location";

export default function IzinPage() {
  const [tab, setTab] = useState<"minta" | "blokir">("minta");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { requestGps } = useUserLocation();

  // Selaraskan tab dengan status izin browser yang sebenarnya.
  useEffect(() => {
    if (!navigator.permissions?.query) return;
    let active = true;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active) return;
        if (status.state === "denied") setTab("blokir");
        status.onchange = () => {
          if (status.state === "denied") setTab("blokir");
        };
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function allow() {
    if (busy) return;
    setBusy(true);
    const gps = await requestGps();
    setBusy(false);
    if (gps.ok) {
      toast.success("Izin lokasi diberikan. Memuat tugas terdekat…");
      router.push("/beranda");
      return;
    }
    setTab("blokir");
    toast.error(gps.error);
  }

  return (
    <>
      <div className="topbar">
        <Link className="icon-btn" href="/beranda" aria-label="Kembali">
          <Icon name="arrow-left" />
        </Link>
        <Badge variant="outline">Izin lokasi</Badge>
      </div>

      <div className="segmented mb-20" role="tablist" aria-label="Status izin">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "minta"}
          className={tab === "minta" ? "is-active" : ""}
          onClick={() => setTab("minta")}
        >
          Minta izin
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "blokir"}
          className={tab === "blokir" ? "is-active" : ""}
          onClick={() => setTab("blokir")}
        >
          Diblokir
        </button>
      </div>

      {tab === "minta" ? (
        <>
          <Card className="card--pad-lg center">
            <span className="empty-icon" style={{ margin: "0 auto 8px" }}>
              <Icon name="my-location" />
            </span>
            <h1 style={{ fontSize: "1.3125rem" }}>Kenapa kami butuh lokasimu?</h1>
            <p className="muted small mt-8" style={{ maxWidth: 360, margin: "8px auto 0" }}>
              Lokasi membuat tugas terdekat lebih relevan dan check-in lebih mudah. Kamu tetap
              memegang kendali.
            </p>
          </Card>

          <div className="stack mt-16">
            {(
              [
                [
                  "navigation",
                  "Tampilkan tugas terdekat",
                  "Menampilkan tugas dalam radius 1–5 km dari posisimu.",
                ],
                [
                  "shield",
                  "Lokasi tetap samar",
                  "Lokasi hanya ditampilkan kasar di feed sampai kamu terpilih.",
                ],
                [
                  "my-location",
                  "Check-in GPS saat tiba",
                  "Mempermudah check-in saat kamu tiba di lokasi tugas.",
                ],
              ] as const
            ).map(([icon, title, body]) => (
              <Card className="card--pad" key={title}>
                <div className="row gap-12 row--top">
                  <span className="job-icon">
                    <Icon name={icon} />
                  </span>
                  <div>
                    <div className="strong" style={{ fontSize: "0.9062rem" }}>
                      {title}
                    </div>
                    <p className="tiny mt-4">{body}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <div className="stack mt-20">
            <Button size="lg" block onClick={allow} disabled={busy}>
              <Icon name="my-location" /> {busy ? "Meminta izin…" : "Izinkan Lokasi"}
            </Button>
            <Button asChild variant="ghost" block>
              <Link href="/beranda">Nanti saja</Link>
            </Button>
          </div>
        </>
      ) : (
        <>
          <Card className="card--danger card--pad-lg">
            <div className="row gap-12">
              <span
                className="empty-icon"
                style={{
                  width: 56,
                  height: 56,
                  background: "var(--danger-container)",
                  color: "var(--danger)",
                  margin: 0,
                }}
              >
                <Icon name="location-off" />
              </span>
              <div>
                <h1 style={{ fontSize: "1.125rem" }}>Izin lokasi diblokir</h1>
                <p className="small muted mt-4">
                  Ikuti langkah singkat ini untuk mengaktifkan kembali di browser kamu.
                </p>
              </div>
            </div>
          </Card>

          <ol className="stack mt-16" style={{ paddingLeft: 0, listStyle: "none" }}>
            {[
              "Ketuk ikon gembok atau pengaturan di bilah alamat browser.",
              "Pilih menu Izin / Permissions lalu ubah Lokasi menjadi Izinkan.",
              "Muat ulang halaman ini.",
            ].map((step, index) => (
              <li className="card card--pad row gap-12 row--top" key={step}>
                <span
                  className="step-num"
                  style={{ margin: 0, width: 32, height: 32, fontSize: "0.875rem", flex: "none" }}
                >
                  {index + 1}
                </span>
                <span className="small">{step}</span>
              </li>
            ))}
          </ol>

          <div className="notice notice--info mt-16">
            <Icon name="language" />
            <span>Tugas Online tetap bisa kamu pakai tanpa izin lokasi.</span>
          </div>

          <div className="stack mt-16">
            <Button block onClick={() => window.location.reload()}>
              <Icon name="refresh" /> Muat ulang halaman
            </Button>
            <Button asChild variant="outline" block>
              <Link href="/beranda">
                <Icon name="bolt" /> Lihat Tugas Online
              </Link>
            </Button>
          </div>
        </>
      )}
    </>
  );
}
