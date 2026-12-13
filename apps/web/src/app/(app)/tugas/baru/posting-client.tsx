"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { JOB_CATEGORIES, type JobCategory } from "@siapsuruh/validators";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { LocationPicker } from "@/components/location-picker";
import { Turnstile } from "@/components/turnstile";
import { formatRupiah } from "@/lib/demo-data";
import { CATEGORY_ICONS, CATEGORY_LABELS } from "@/lib/job-meta";
import { getTurnstileSiteKey } from "@/lib/supabase/config";
import { useUserLocation } from "@/lib/use-user-location";

async function photoToDataUrl(file: File) {
  const bitmap = await createImageBitmap(file);
  const max = 1200;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas tidak tersedia.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}

export function PostingClient({ demoMode = true }: { demoMode?: boolean }) {
  const {
    state,
    hydrated,
    analyze,
    setDraftText,
    setDraftPhotos,
    setDraftPayment,
    setDraftMode,
    clearDraft,
  } = useDemo();
  const { location, setLocation, requestGps } = useUserLocation();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(state.draft.text);
  const [category, setCategory] = useState<JobCategory | null>(state.draft.category ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileKey = getTurnstileSiteKey();
  const router = useRouter();
  const photos = state.draft.photos ?? [];
  const mode = state.draft.mode ?? "offline";
  const paymentMethod = mode === "online" ? "escrow" : (state.draft.paymentMethod ?? "escrow");

  useEffect(() => {
    if (!hydrated) return;
    setText(state.draft.text);
    setCategory(state.draft.category ?? null);
  }, [hydrated, state.draft.text, state.draft.category]);

  async function handleGps() {
    const result = await requestGps();
    if (result.ok) {
      setPickerOpen(false);
      toast.success(`Lokasi diatur ke ${result.location.label}.`);
    } else {
      toast.error(result.error);
    }
    return result;
  }

  async function addPhotos(files: FileList | null) {
    const picked = Array.from(files ?? []).slice(0, 3 - photos.length);
    if (!picked.length) return;
    setPhotoBusy(true);
    try {
      const encoded = await Promise.all(picked.map(photoToDataUrl));
      setDraftPhotos([...photos, ...encoded]);
    } catch {
      toast.error("Gagal memproses foto. Coba file lain.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function removePhoto(index: number) {
    setDraftPhotos(photos.filter((_, position) => position !== index));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (text.trim().length < 12) {
      toast.error("Ceritakan minimal satu kalimat agar AI bisa membantu.");
      return;
    }
    if (turnstileKey && !captchaToken) {
      toast.error("Selesaikan verifikasi anti-bot dulu.");
      return;
    }
    setLoading(true);
    setRejected(null);
    setDraftText(text);
    const preview = await analyze(text, category ?? undefined, captchaToken ?? undefined);
    setLoading(false);
    if (!preview) {
      toast.error("Analisis gagal. Coba lagi sebentar.");
      return;
    }
    if (!preview.safety.ok) {
      setRejected(preview.safety.reason ?? "Teks belum lolos pemeriksaan keamanan.");
      return;
    }
    router.push("/tugas/baru/pratinjau");
  }

  return (
    <div style={{ maxWidth: 600, margin: "0 auto" }}>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/beranda" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
            Tugas Baru
          </div>
        </div>
        <Badge variant="primary" icon="lock">
          Draf lokal
        </Badge>
      </div>

      <Card className="card--soft card--pad mb-16">
        <div className="row gap-10 row--top">
          <span style={{ color: "var(--tier-gold)" }}>
            <Icon name="bolt" />
          </span>
          <div>
            <div
              className="strong"
              style={{ fontSize: "0.9062rem", color: "var(--on-primary-soft)" }}
            >
              Tulis aja dengan bahasa sehari-hari.
            </div>
            <p className="tiny mt-4" style={{ color: "var(--on-primary-soft)", opacity: 0.8 }}>
              Nanti AI yang rapikan jadi checklist. Harga kamu tentukan sendiri, dan semua tetap
              bisa diedit.
            </p>
          </div>
        </div>
      </Card>

      <form className="stack-lg" onSubmit={submit}>
        <div className="field">
          <div className="row--between">
            <label className="label" htmlFor="taskText">
              Apa yang kamu butuhkan?
            </label>
            <span className="tiny row gap-4" style={{ color: "var(--success)" }}>
              <Icon name="check-circle" className="icon--sm" /> Draf tersimpan otomatis
            </span>
          </div>
          <div className="textarea-wrap">
            <textarea
              className="textarea"
              id="taskText"
              name="task"
              maxLength={500}
              required
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setDraftText(event.target.value);
              }}
              placeholder="Contoh: Butuh bantuin angkat kulkas kecil ke lantai 3 kosan sore ini, ada tangga tanpa lift…"
            />
            <span className="char-count">{text.length}/500</span>
          </div>
          <div className="row gap-8 wrap mt-8">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={photoBusy || photos.length >= 3}
              onClick={() => photoInputRef.current?.click()}
            >
              <Icon name="add-photo" /> {photoBusy ? "Memproses…" : "Tambah foto"}{" "}
              <span className="tiny">(opsional)</span>
            </Button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => {
                void addPhotos(event.target.files);
                event.target.value = "";
              }}
            />
            <span className="tiny muted">{photos.length}/3</span>
          </div>
          {photos.length ? (
            <div className="row gap-8 wrap mt-8">
              {photos.map((photo, index) => (
                <div key={photo} style={{ position: "relative", width: 72, height: 72 }}>
                  <div
                    role="img"
                    aria-label={`Foto ${index + 1}`}
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 10,
                      backgroundImage: `url(${photo})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(index)}
                    aria-label={`Hapus foto ${index + 1}`}
                    style={{
                      position: "absolute",
                      top: -6,
                      right: -6,
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: "var(--danger)",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                      border: 0,
                    }}
                  >
                    <Icon name="x" className="icon--sm" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="field">
          <span className="label">
            Kategori <span className="opt">opsional, AI bisa menebak</span>
          </span>
          <div className="chip-row">
            <button
              type="button"
              className={`chip${category === null ? " is-active" : ""}`}
              onClick={() => setCategory(null)}
            >
              <Icon name="sparkles" /> Otomatis
            </button>
            {JOB_CATEGORIES.map((id) => (
              <button
                key={id}
                type="button"
                className={`chip${category === id ? " is-active" : ""}`}
                onClick={() => setCategory(id)}
              >
                <Icon name={CATEGORY_ICONS[id] ?? "clipboard"} /> {CATEGORY_LABELS[id] ?? id}
              </button>
            ))}
          </div>
        </div>

        <Card className="card--pad">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--info-container)", color: "var(--info)" }}
            >
              <Icon name={mode === "online" ? "bolt" : "map-pin"} />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Jenis pekerjaan
              </div>
              <p className="tiny mt-2">
                {mode === "online"
                  ? "Online: dikerjakan jarak jauh, tanpa lokasi, pembayaran wajib Escrow."
                  : "Offline: dikerjakan di lokasi, bisa Escrow atau COD."}
              </p>
            </div>
          </div>
          <div className="chip-row mt-8">
            <button
              type="button"
              className={`chip${mode === "offline" ? " is-active" : ""}`}
              onClick={() => setDraftMode("offline")}
            >
              <Icon name="map-pin" /> Offline
            </button>
            <button
              type="button"
              className={`chip${mode === "online" ? " is-active" : ""}`}
              onClick={() => setDraftMode("online")}
            >
              <Icon name="bolt" /> Online
            </button>
          </div>
        </Card>

        <Card className="card--pad">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--warning-container)", color: "var(--warning)" }}
            >
              <Icon name="wallet" />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Metode pembayaran
              </div>
              <p className="tiny mt-2">
                {paymentMethod === "cod"
                  ? "COD: requester bayar tunai saat selesai. Solver kena komisi 10%."
                  : "Escrow: dana aman, cair setelah tugas selesai."}
              </p>
            </div>
          </div>
          <div className="chip-row mt-8">
            <button
              type="button"
              className={`chip${paymentMethod === "escrow" ? " is-active" : ""}`}
              onClick={() => setDraftPayment("escrow")}
            >
              <Icon name="shield-check" /> Escrow
            </button>
            {mode === "offline" ? (
              <button
                type="button"
                className={`chip${paymentMethod === "cod" ? " is-active" : ""}`}
                onClick={() => setDraftPayment("cod")}
              >
                <Icon name="wallet" /> COD
              </button>
            ) : null}
          </div>
          {paymentMethod === "cod" ? (
            <p className="tiny mt-8">
              COD: offline, Rp10.000–Rp500.000, butuh email terverifikasi, umur akun cukup, dan
              komisi 10% (bisa jadi utang maks Rp100.000).
            </p>
          ) : null}
        </Card>

        <Card className="card--pad">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--info-container)", color: "var(--info)" }}
            >
              <Icon name="map-pin" />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Lokasi tugas
              </div>
              <p className="tiny mt-2">
                {mode === "online"
                  ? "Tugas online tidak memerlukan lokasi fisik."
                  : location
                    ? `${location.label}${location.sublabel ? ` · ${location.sublabel}` : ""}`
                    : "Belum diatur. Wajib untuk tugas offline."}
              </p>
            </div>
            {mode === "offline" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                <Icon name="map-pin" /> {location ? "Ubah" : "Atur"}
              </Button>
            ) : null}
          </div>
        </Card>

        <Card className="card--pad">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--success-container)", color: "var(--success)" }}
            >
              <Icon name="shield-check" />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Dana &amp; keamanan
              </div>
              <p className="tiny mt-2">
                Saldo kamu{" "}
                <strong style={{ color: "var(--text)" }}>{formatRupiah(state.balance)}</strong>.
                Dana dikunci di escrow setelah Solver mengambil tugas, bukan saat publish.
              </p>
            </div>
          </div>
        </Card>

        {rejected ? (
          <div className="notice notice--danger">
            <Icon name="warning" />
            <span>{rejected}</span>
          </div>
        ) : null}

        {turnstileKey ? (
          <div className="mb-12">
            <Turnstile siteKey={turnstileKey} onToken={setCaptchaToken} />
          </div>
        ) : null}

        <div className="stack">
          <Button type="submit" size="lg" block disabled={loading}>
            <Icon name="sparkles" /> {loading ? "Menganalisis…" : "Analisis dengan AI"}
          </Button>
          <p className="tiny center">
            Teks akan diperiksa ulang sebelum tayang. Tugas berbahaya tidak akan dipublikasikan.
          </p>
          {demoMode ? (
            <Button asChild variant="ghost" size="sm" block>
              <Link href="/tugas/baru/kondisi">
                <Icon name="help" /> Lihat kondisi khusus posting
              </Link>
            </Button>
          ) : null}
          {text ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setText("");
                clearDraft();
                toast.success("Draf dihapus.");
              }}
            >
              <Icon name="trash" /> Hapus draf
            </button>
          ) : null}
        </div>
      </form>

      <LocationPicker
        open={pickerOpen}
        current={location}
        onClose={() => setPickerOpen(false)}
        onSelect={(next) => {
          setLocation(next);
          setPickerOpen(false);
        }}
        onUseGps={handleGps}
      />
    </div>
  );
}
