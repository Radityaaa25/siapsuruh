"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import {
  type AiPreview,
  type CheckListItem,
  type JobStop,
  ROUTE_PER_KM_IDR,
  routeDistanceMeters,
  routeSurchargeIdr,
} from "@siapsuruh/validators";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { LocationPicker } from "@/components/location-picker";
import { formatRupiah } from "@/lib/demo-data";
import { fallbackPosition } from "@/lib/geo";
import { CATEGORY_ICONS, CATEGORY_LABELS, rewardPoints } from "@/lib/job-meta";
import { type UserLocation, useUserLocation } from "@/lib/use-user-location";

const MIN_PRICE = 5_000;
const MAX_PRICE = 10_000_000;
const PRICE_STEP = 5_000;

export function PratinjauClient() {
  const { state, analyze, publishJob } = useDemo();
  const { location, setLocation, requestGps } = useUserLocation();
  const router = useRouter();
  const started = useRef(false);
  const [title, setTitle] = useState("");
  const [checklist, setChecklist] = useState<CheckListItem[]>([]);
  const [price, setPrice] = useState(50_000);
  const [pickerTarget, setPickerTarget] = useState<"pickup" | "destination" | null>(null);
  const [destination, setDestination] = useState<UserLocation | null>(null);
  const [routeMode, setRouteMode] = useState(false);
  const [pickupAddress, setPickupAddress] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [publishing, setPublishing] = useState(false);
  const preview = state.draft.preview;
  const loading = state.draft.loading;
  // Mode dipilih user di langkah posting; fallback ke hasil AI.
  const mode = state.draft.mode ?? preview?.mode ?? "offline";

  useEffect(() => {
    if (!preview && !loading && state.draft.text.trim().length >= 12 && !started.current) {
      started.current = true;
      void analyze(state.draft.text, state.draft.category);
    }
  }, [preview, loading, state.draft.text, state.draft.category, analyze]);

  useEffect(() => {
    if (!preview) return;
    setTitle(preview.title);
    setChecklist(
      preview.checklist.map((item, index) => ({
        id: item.id || `chk-${index}`,
        label: item.label,
      })),
    );
  }, [preview]);

  useEffect(() => {
    if (location) {
      setPickupAddress(
        (current) => current || [location.label, location.sublabel].filter(Boolean).join(", "),
      );
    }
  }, [location]);

  useEffect(() => {
    if (destination) {
      setDestinationAddress(
        (current) =>
          current || [destination.label, destination.sublabel].filter(Boolean).join(", "),
      );
    }
  }, [destination]);

  async function handleGps() {
    const target = pickerTarget;
    const previous = location;
    const result = await requestGps();
    if (result.ok) {
      if (target === "destination") {
        setDestination(result.location);
        if (previous) setLocation(previous);
      }
      setPickerTarget(null);
      toast.success(`Lokasi diatur ke ${result.location.label}.`);
    } else {
      toast.error(result.error);
    }
    return result;
  }

  async function publish() {
    if (!preview) return;
    if (title.trim().length < 4) {
      toast.error("Judul tugas minimal 4 karakter.");
      return;
    }
    const clean = checklist.filter((item) => item.label.trim().length >= 3);
    if (clean.length < 2) {
      toast.error("Checklist minimal 2 item yang jelas.");
      return;
    }
    if (price < MIN_PRICE || price > MAX_PRICE || price % 1_000 !== 0) {
      toast.error("Harga minimal Rp5.000, maksimal Rp10.000.000, kelipatan Rp1.000.");
      return;
    }
    if (mode === "offline" && !location) {
      toast.error("Atur lokasi tugas dulu untuk tugas offline.");
      setPickerTarget("pickup");
      return;
    }
    if (mode === "offline" && routeMode) {
      if (!destination) {
        toast.error("Atur titik tujuan untuk tugas rute dua lokasi.");
        setPickerTarget("destination");
        return;
      }
      if (pickupAddress.trim().length < 8) {
        toast.error("Tulis alamat lengkap titik jemput.");
        return;
      }
      if (destinationAddress.trim().length < 8) {
        toast.error("Tulis alamat lengkap titik tujuan.");
        return;
      }
    }
    if (paymentMethod === "cod") {
      if (mode !== "offline") {
        toast.error("COD hanya untuk tugas offline.");
        return;
      }
      if (price < 10_000 || price > 500_000) {
        toast.error("COD hanya Rp10.000–Rp500.000.");
        return;
      }
    }
    setPublishing(true);
    const selected: AiPreview = {
      ...preview,
      mode,
      title: title.trim(),
      checklist: clean,
      priceMin: price,
      priceMax: price,
    };
    const stops: JobStop[] | undefined =
      mode === "offline" && routeMode && location && destination
        ? [
            {
              kind: "pickup",
              label: location.label,
              area: location.label,
              address: pickupAddress.trim(),
              lat: location.lat,
              lng: location.lng,
            },
            {
              kind: "destination",
              label: destination.label,
              area: destination.label,
              address: destinationAddress.trim(),
              lat: destination.lat,
              lng: destination.lng,
            },
          ]
        : undefined;
    try {
      const job = await publishJob(
        selected,
        state.draft.text,
        mode === "offline" && location
          ? { label: location.label, lat: location.lat, lng: location.lng }
          : undefined,
        paymentMethod,
        stops,
      );
      toast.success("Tugas berhasil tayang.");
      router.push(`/tugas/${job.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menerbitkan tugas.");
      setPublishing(false);
    }
  }

  if (loading || (!preview && started.current)) {
    return (
      <>
        <div className="topbar">
          <div className="row gap-10">
            <Link className="icon-btn" href="/tugas/baru" aria-label="Kembali">
              <Icon name="arrow-left" />
            </Link>
            <div>
              <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
                Pratinjau Tugas AI
              </div>
              <div className="topbar-sub">Periksa dan edit sebelum tayang</div>
            </div>
          </div>
          <Badge variant="info" icon="sparkles">
            AI
          </Badge>
        </div>
        <Card className="card--pad-lg ai-loading">
          <div className="ai-loading-head">
            <Icon name="sparkles" /> AI sedang merapikan tugasmu…
          </div>
          <div>
            <div className="skeleton skeleton-text" style={{ width: "30%" }} />
            <div className="skeleton skeleton-title" style={{ width: "80%", height: 22 }} />
            <div className="skeleton skeleton-text" style={{ width: "55%" }} />
          </div>
          <Card className="card--pad card--flat" style={{ borderColor: "var(--line)" }}>
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-text" />
            <div className="skeleton skeleton-text" style={{ width: "85%" }} />
            <div className="skeleton skeleton-text" style={{ width: "70%" }} />
          </Card>
          <div className="row gap-8 tiny">
            <Icon name="shield-check" className="icon--sm" /> Memeriksa keamanan teks dan menyusun
            checklist objektif…
          </div>
        </Card>
      </>
    );
  }

  if (!preview) {
    return (
      <>
        <div className="topbar">
          <div className="row gap-10">
            <Link className="icon-btn" href="/tugas/baru" aria-label="Kembali">
              <Icon name="arrow-left" />
            </Link>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Pratinjau Tugas AI
            </div>
          </div>
        </div>
        <Card className="empty">
          <div className="empty-icon">
            <Icon name="sparkles" />
          </div>
          <h3>Belum ada pratinjau</h3>
          <p>Tulis kebutuhanmu dulu agar AI bisa menyusun judul dan checklist.</p>
          <Button asChild className="mt-12">
            <Link href="/tugas/baru">
              <Icon name="plus" /> Tulis tugas
            </Link>
          </Button>
        </Card>
      </>
    );
  }

  if (!preview.safety.ok) {
    return (
      <>
        <div className="topbar">
          <div className="row gap-10">
            <Link className="icon-btn" href="/tugas/baru" aria-label="Kembali">
              <Icon name="arrow-left" />
            </Link>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Perlu Diubah
            </div>
          </div>
        </div>
        <Card className="card--pad">
          <div className="empty">
            <div
              className="empty-icon"
              style={{ background: "var(--danger-container)", color: "var(--danger)" }}
            >
              <Icon name="warning" />
            </div>
            <h3>Tugas belum bisa tayang</h3>
            <p>{preview.safety.reason ?? "Teks belum lolos pemeriksaan keamanan."}</p>
            <Button asChild className="mt-12">
              <Link href="/tugas/baru">
                <Icon name="edit" /> Ubah deskripsi
              </Link>
            </Button>
          </div>
        </Card>
      </>
    );
  }

  const points = rewardPoints(preview.estimatedMinutes);
  const paymentMethod = mode === "online" ? "escrow" : (state.draft.paymentMethod ?? "escrow");
  const validPrice = price >= MIN_PRICE && price <= MAX_PRICE && price % 1_000 === 0;
  const codValid =
    paymentMethod !== "cod" || (mode === "offline" && price >= 10_000 && price <= 500_000);
  const routeStops =
    routeMode && location && destination
      ? [
          { lat: location.lat, lng: location.lng },
          { lat: destination.lat, lng: destination.lng },
        ]
      : null;
  const routeDistance = routeStops ? routeDistanceMeters(routeStops) : 0;
  const routeSurcharge = routeSurchargeIdr(routeDistance);
  const routeReady =
    !routeMode ||
    (Boolean(destination) &&
      pickupAddress.trim().length >= 8 &&
      destinationAddress.trim().length >= 8);
  const canPublish =
    checklist.filter((item) => item.label.trim().length >= 3).length >= 2 &&
    validPrice &&
    codValid &&
    (mode === "online" || (Boolean(location) && routeReady));

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/tugas/baru" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Pratinjau Tugas AI
            </div>
            <div className="topbar-sub">Periksa dan edit sebelum tayang</div>
          </div>
        </div>
        <Badge variant={preview.source === "groq" ? "primary" : "info"} icon="sparkles">
          {preview.source === "groq" ? "AI Groq" : "AI lokal"}
        </Badge>
      </div>

      {preview.source === "fallback" ? (
        <div className="notice notice--info mb-16">
          <Icon name="info" />
          <span>
            Groq belum aktif di lingkungan ini, jadi pratinjau dibuat dengan aturan lokal. Hasil
            tetap bisa diedit.
          </span>
        </div>
      ) : null}

      <div className="grid-2">
        <div className="stack-lg">
          <Card className="card--pad">
            <div className="row--between">
              <Badge variant="primary" icon="sparkles">
                Hasil rapikan AI
              </Badge>
              <span className="tiny">Bisa diubah</span>
            </div>
            <input
              className="input mt-12"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              aria-label="Judul tugas"
              style={{ fontSize: "1.25rem", fontWeight: 700, fontFamily: "var(--font-display)" }}
            />
            <p className="small muted mt-8">{state.draft.text}</p>
            {state.draft.photos?.length ? (
              <div className="row gap-8 wrap mt-12">
                {state.draft.photos.map((photo, index) => (
                  <div
                    key={photo}
                    role="img"
                    aria-label={`Foto tugas ${index + 1}`}
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 10,
                      backgroundImage: `url(${photo})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                ))}
              </div>
            ) : null}
            <div className="row gap-6 wrap mt-12">
              <Badge variant="outline" icon={CATEGORY_ICONS[preview.category] ?? "clipboard"}>
                {CATEGORY_LABELS[preview.category] ?? preview.category}
              </Badge>
              <Badge variant={paymentMethod === "cod" ? "warning" : "success"} icon="wallet">
                {paymentMethod === "cod" ? "COD 10%" : "Escrow"}
              </Badge>
              <Badge variant="warning" icon="map-pin">
                {mode === "offline" ? "Offline" : "Online"}
              </Badge>
              <Badge variant="outline" icon="clock">
                ± {preview.estimatedMinutes} menit
              </Badge>
              <Badge variant="outline" icon="users">
                Tenaga:{" "}
                {preview.estimatedMinutes > 90
                  ? "Berat"
                  : preview.estimatedMinutes > 40
                    ? "Sedang"
                    : "Ringan"}
              </Badge>
            </div>
            <div className="row gap-6 tiny mt-12" style={{ color: "var(--success)" }}>
              <Icon name="check-circle" className="icon--sm" /> Teks lolos pemeriksaan keamanan
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>
                Checklist selesai{" "}
                <Badge variant="success">{checklist.length} item • objektif</Badge>
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setChecklist((items) => [
                    ...items,
                    { id: `chk-${Date.now()}`, label: "Item baru" },
                  ])
                }
              >
                <Icon name="plus" /> Tambah
              </Button>
            </div>
            <div className="stack-sm">
              {checklist.map((item, index) => (
                <div
                  key={item.id}
                  className="row gap-8 row--top"
                  style={{
                    padding: "10px 0",
                    borderBottom:
                      index === checklist.length - 1 ? undefined : "1px dashed var(--line)",
                  }}
                >
                  <span className="checklist">
                    <span className="check-box">
                      <Icon name="check" />
                    </span>
                  </span>
                  <input
                    className="input grow"
                    value={item.label}
                    aria-label={`Checklist ${index + 1}`}
                    onChange={(event) =>
                      setChecklist((items) =>
                        items.map((entry) =>
                          entry.id === item.id ? { ...entry, label: event.target.value } : entry,
                        ),
                      )
                    }
                    style={{ border: 0, background: "transparent", padding: 0 }}
                  />
                  <button
                    type="button"
                    className="icon-btn icon-btn--plain"
                    style={{ width: 36, height: 36, color: "var(--danger)" }}
                    onClick={() =>
                      setChecklist((items) => items.filter((entry) => entry.id !== item.id))
                    }
                    aria-label="Hapus item"
                  >
                    <Icon name="trash" className="icon--sm" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Atur harga tugas</h2>
              <span className="points-pill">
                <Icon name="star-fill" /> +{points} poin
              </span>
            </div>
            <p className="small muted">
              Kamu yang menentukan harga. AI hanya menganalisis tingkat kesulitan untuk menghitung
              poin Solver.
            </p>
            <p className="tiny muted mt-4">
              Masukkan total imbalan untuk Solver, termasuk biaya barang/transport kalau ada.
            </p>
            <div className="row gap-12 mt-12">
              <Button
                variant="outline"
                className="btn--icon"
                aria-label="Kurangi harga"
                disabled={price <= MIN_PRICE}
                onClick={() => setPrice((value) => Math.max(MIN_PRICE, value - PRICE_STEP))}
              >
                <Icon name="minus" />
              </Button>
              <div className="grow">
                <label className="label" htmlFor="jobPrice">
                  Harga tugas
                </label>
                <div className="row gap-6">
                  <span className="strong">Rp</span>
                  <input
                    id="jobPrice"
                    className="input grow"
                    inputMode="numeric"
                    value={price.toLocaleString("id-ID")}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "");
                      setPrice(digits ? Math.min(MAX_PRICE, Number(digits)) : 0);
                    }}
                    onBlur={() =>
                      setPrice((value) =>
                        Math.min(MAX_PRICE, Math.max(MIN_PRICE, Math.round(value / 1_000) * 1_000)),
                      )
                    }
                  />
                </div>
              </div>
              <Button
                variant="outline"
                className="btn--icon"
                aria-label="Tambah harga"
                disabled={price >= MAX_PRICE}
                onClick={() => setPrice((value) => Math.min(MAX_PRICE, value + PRICE_STEP))}
              >
                <Icon name="plus" />
              </Button>
            </div>
            <div className={`notice ${validPrice ? "notice--success" : "notice--neutral"} mt-12`}>
              <Icon name={validPrice ? "check-circle" : "info"} />
              <span>
                {validPrice
                  ? `Imbalan ${formatRupiah(price)} akan diterima Solver setelah tugas selesai.`
                  : "Harga minimal Rp5.000 dan kelipatan Rp1.000."}
              </span>
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Tentukan lokasi</h2>
              <Badge variant="outline" icon="map-pin">
                {routeMode ? "2 titik" : "1 titik"}
              </Badge>
            </div>
            {mode === "online" ? (
              <div className="notice notice--neutral mt-8">
                <Icon name="bolt" />
                <span>Tugas online tidak memerlukan lokasi fisik.</span>
              </div>
            ) : (
              <>
                <label className="row gap-8 small mb-12" style={{ cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={routeMode}
                    onChange={(event) => setRouteMode(event.target.checked)}
                  />
                  <span>
                    <strong>Rute dua lokasi</strong> · jemput lalu antar ke tujuan
                  </span>
                </label>

                <div className="row--between">
                  <div className="strong">{routeMode ? "1. Titik jemput" : "Lokasi tugas"}</div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPickerTarget("pickup")}
                  >
                    <Icon name="map-pin" /> {location ? "Ubah" : "Atur"}
                  </Button>
                </div>
                {location ? (
                  <>
                    <div className="map mt-8" style={{ minHeight: routeMode ? 150 : 220 }}>
                      <div className="map-pins">
                        <button
                          type="button"
                          className="map-pin map-pin--primary"
                          style={fallbackPosition(location)}
                          onClick={() => setPickerTarget("pickup")}
                        >
                          <Icon name="map-pin" className="icon--sm" /> {location.label}
                        </button>
                      </div>
                    </div>
                    <p className="tiny muted mt-8">
                      {location.sublabel ?? "Lokasi tersimpan di perangkat ini."}
                    </p>
                  </>
                ) : (
                  <div className="notice notice--neutral mt-12">
                    <Icon name="map-pin" />
                    <span>
                      Belum ada lokasi. Atur lokasi supaya tugas offline muncul di Peta dan bisa
                      ditemukan Solver terdekat.
                    </span>
                  </div>
                )}
                <label className="label mt-12" htmlFor="pickupAddress">
                  Alamat lengkap {routeMode ? "titik jemput" : "tugas"}
                </label>
                <input
                  id="pickupAddress"
                  className="input"
                  value={pickupAddress}
                  onChange={(event) => setPickupAddress(event.target.value)}
                  placeholder="Nama jalan, nomor, RT/RW, kelurahan"
                  maxLength={300}
                  disabled={!location}
                />

                {routeMode ? (
                  <>
                    <div className="divider" style={{ margin: "14px 0" }} />
                    <div className="row--between">
                      <div className="strong">2. Titik tujuan</div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPickerTarget("destination")}
                      >
                        <Icon name="map-pin" /> {destination ? "Ubah" : "Atur"}
                      </Button>
                    </div>
                    {destination ? (
                      <p className="tiny muted mt-8">
                        {destination.label}
                        {destination.sublabel ? ` · ${destination.sublabel}` : ""}
                      </p>
                    ) : (
                      <div className="notice notice--neutral mt-12">
                        <Icon name="map-pin" />
                        <span>Belum ada titik tujuan.</span>
                      </div>
                    )}
                    <label className="label mt-12" htmlFor="destinationAddress">
                      Alamat lengkap titik tujuan
                    </label>
                    <input
                      id="destinationAddress"
                      className="input"
                      value={destinationAddress}
                      onChange={(event) => setDestinationAddress(event.target.value)}
                      placeholder="Nama jalan, nomor, RT/RW, kelurahan"
                      maxLength={300}
                      disabled={!destination}
                    />
                    {routeDistance > 0 ? (
                      <>
                        <div className="notice notice--info mt-12">
                          <Icon name="navigation" />
                          <span>
                            Jarak rute ± {(routeDistance / 1000).toFixed(1)} km. Saran tambahan
                            transport {formatRupiah(routeSurcharge)} (
                            {formatRupiah(ROUTE_PER_KM_IDR)}
                            /km).
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-8"
                          onClick={() =>
                            setPrice((value) =>
                              Math.min(
                                MAX_PRICE,
                                Math.round((value + routeSurcharge) / 1_000) * 1_000,
                              ),
                            )
                          }
                        >
                          <Icon name="plus" /> Tambahkan saran ke harga
                        </Button>
                      </>
                    ) : null}
                  </>
                ) : null}

                <div className="notice notice--neutral mt-12">
                  <Icon name="lock" />
                  <span>
                    Alamat persis hanya dibuka untuk Solver terpilih setelah kesepakatan. Feed tetap
                    menampilkan area.
                  </span>
                </div>
              </>
            )}
          </Card>
        </div>

        <aside className="stack-lg sticky-col">
          <Card className="card--pad">
            <h2 className="mb-12" style={{ fontSize: "0.9375rem" }}>
              Ringkasan
            </h2>
            <div className="row--between small">
              <span className="muted">Imbalan</span>
              <strong>{formatRupiah(price)}</strong>
            </div>
            <div className="divider" style={{ margin: "10px 0" }} />
            <div className="row--between small">
              <span className="muted">Poin Solver</span>
              <strong style={{ color: "var(--tier-gold)" }}>+{points} poin</strong>
            </div>
            <div className="divider" style={{ margin: "10px 0" }} />
            <div className="row--between small">
              <span className="muted">Saldo kamu</span>
              <strong>{formatRupiah(state.balance)}</strong>
            </div>
            <div className="notice notice--success mt-12" style={{ fontSize: "0.7812rem" }}>
              <Icon name="shield-check" />
              <span>Dana baru dikunci setelah tugas diambil Solver.</span>
            </div>
          </Card>

          <Button size="lg" block onClick={publish} disabled={publishing || !canPublish}>
            <Icon name="bolt" /> {publishing ? "Menerbitkan…" : "Publish Tugas"}
          </Button>
          <p className="tiny center">Teks akan diperiksa ulang sebelum tayang.</p>
          <Button asChild variant="ghost" size="sm" block>
            <Link href="/tugas/baru">
              <Icon name="edit" /> Kembali edit deskripsi
            </Link>
          </Button>
        </aside>
      </div>

      <div className="bottom-bar">
        <div className="row--between gap-12">
          <div>
            <div className="tiny muted">Total imbalan</div>
            <div className="strong">{formatRupiah(price)}</div>
          </div>
          <Button onClick={publish} disabled={publishing || !canPublish}>
            <Icon name="bolt" /> {publishing ? "Menerbitkan…" : "Publish"}
          </Button>
        </div>
      </div>

      <LocationPicker
        open={pickerTarget !== null}
        current={pickerTarget === "destination" ? destination : location}
        onClose={() => setPickerTarget(null)}
        onSelect={(next) => {
          if (pickerTarget === "destination") {
            setDestination(next);
            setDestinationAddress([next.label, next.sublabel].filter(Boolean).join(", "));
          } else {
            setLocation(next);
            setPickupAddress([next.label, next.sublabel].filter(Boolean).join(", "));
          }
          setPickerTarget(null);
        }}
        onUseGps={handleGps}
      />
    </>
  );
}
