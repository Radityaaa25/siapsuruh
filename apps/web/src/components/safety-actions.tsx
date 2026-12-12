"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";

const REASONS: { value: string; label: string }[] = [
  { value: "penipuan", label: "Penipuan / minta uang di luar aplikasi" },
  { value: "perampokan", label: "Ancaman / perampokan" },
  { value: "pelecehan", label: "Pelecehan" },
  { value: "tidak-aman", label: "Lokasi/permintaan tidak aman" },
  { value: "spam", label: "Spam atau tidak relevan" },
  { value: "lainnya", label: "Lainnya" },
];

export function SafetyActions({
  jobId,
  otherUserId,
  otherName,
}: {
  jobId: string;
  otherUserId?: string;
  otherName: string;
}) {
  const { state, reportJob, blockUser, unblockUser } = useDemo();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]?.value ?? "lainnya");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState(false);
  const blocked = Boolean(otherUserId && (state.blockedUserIds ?? []).includes(otherUserId));

  async function sendReport() {
    setBusy(true);
    try {
      await reportJob(jobId, reason, note.trim() || undefined);
      toast.success("Laporan terkirim. Tim akan meninjau.");
      setOpen(false);
      setNote("");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock() {
    if (!otherUserId || toggling) return;
    setToggling(true);
    try {
      if (blocked) {
        await unblockUser(otherUserId);
        toast.success(`${otherName} dibuka blokirnya.`);
      } else {
        await blockUser(otherUserId);
        toast.success(`${otherName} diblokir.`);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setToggling(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label="Laporkan atau blokir"
        onClick={() => setOpen(true)}
      >
        <Icon name="flag" />
      </button>

      {open ? (
        <div className="loc-overlay">
          <button
            type="button"
            className="loc-backdrop"
            aria-label="Tutup"
            onClick={() => setOpen(false)}
          />
          <div
            className="loc-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
          >
            <div className="loc-head">
              <span className="loc-head-icon" aria-hidden="true">
                <Icon name="flag" />
              </span>
              <div className="grow">
                <h2 id="report-title">Laporkan / blokir</h2>
                <p>Bantu jaga keamanan. Laporan bersifat rahasia.</p>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--plain"
                aria-label="Tutup"
                onClick={() => setOpen(false)}
              >
                <Icon name="x" />
              </button>
            </div>
            <div className="loc-body stack">
              <div className="stack-sm">
                {REASONS.map((item) => (
                  <label key={item.value} className="row gap-8 small" style={{ cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="report-reason"
                      checked={reason === item.value}
                      onChange={() => setReason(item.value)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
              <textarea
                className="input"
                rows={3}
                maxLength={1000}
                placeholder="Kronologi singkat (opsional)"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <Button block onClick={sendReport} disabled={busy}>
                <Icon name="send" /> {busy ? "Mengirim…" : "Kirim laporan"}
              </Button>
              {otherUserId ? (
                <>
                  <div className="divider" />
                  <Button variant="outline" block onClick={toggleBlock} disabled={toggling}>
                    <Icon name={blocked ? "user" : "x"} />{" "}
                    {toggling
                      ? "Memproses…"
                      : blocked
                        ? `Buka blokir ${otherName}`
                        : `Blokir ${otherName}`}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function SosActions({ jobId, title }: { jobId: string; title: string }) {
  const [busy, setBusy] = useState(false);

  function callPolice() {
    window.location.href = "tel:110";
  }

  async function shareLocation() {
    setBusy(true);
    try {
      const coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(
          (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 8000 },
        );
      });
      const link = coords
        ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
        : `/tugas/${jobId}`;
      const text = `Siapsuruh: aku sedang tugas offline "${title}". Lokasiku: ${link}`;
      if (navigator.share) {
        await navigator.share({ title: "Lokasi tugas Siapsuruh", text }).catch(() => undefined);
      } else {
        await navigator.clipboard?.writeText(text);
        toast.success("Info lokasi disalin. Kirim ke kontak tepercaya.");
      }
    } catch {
      toast.error("Gagal membagikan lokasi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="card--pad">
      <div className="card-head">
        <h2>Keamanan tugas</h2>
        <Badge variant="warning" icon="shield">
          Offline
        </Badge>
      </div>
      <p className="small muted">
        Bertemu di tempat ramai, beri tahu kontak tepercaya, dan pakai tombol darurat bila merasa
        terancam.
      </p>
      <div className="row gap-8 mt-12">
        <Button variant="outline" className="grow" onClick={callPolice}>
          <Icon name="warning" /> Panggil 110
        </Button>
        <Button variant="outline" className="grow" disabled={busy} onClick={shareLocation}>
          <Icon name="share" /> {busy ? "Membagikan…" : "Bagikan lokasi"}
        </Button>
      </div>
    </Card>
  );
}
