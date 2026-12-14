"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";
import {
  DEMO_TOPUP_CHANNELS,
  DEMO_TOPUP_MAX_IDR,
  DEMO_TOPUP_METHODS,
  DEMO_TOPUP_MIN_IDR,
  type DemoTopupMethod,
  demoTopupMethodLabel,
} from "@/lib/demo-wallet";

const TX_ICON: Record<string, string> = {
  in: "arrow-right",
  out: "arrow-right",
  escrow: "lock",
  fee: "payments",
};

const TOPUP_PRESETS = [20_000, 50_000, 100_000, 200_000, 500_000];
type TopupStage = "form" | "pay" | "success";

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function qrPattern(seed: string, size: number) {
  const cells: { x: number; y: number; filled: boolean }[] = [];
  const finder = (x: number, y: number, ox: number, oy: number) => {
    if (x < ox || x >= ox + 7 || y < oy || y >= oy + 7) return null;
    const lx = x - ox;
    const ly = y - oy;
    const border = lx === 0 || ly === 0 || lx === 6 || ly === 6;
    const center = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
    return border || center;
  };
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const fixed = finder(x, y, 0, 0) ?? finder(x, y, size - 7, 0) ?? finder(x, y, 0, size - 7);
      if (fixed !== null) {
        cells.push({ x, y, filled: fixed });
        continue;
      }
      hash ^= x + 0x9e3779b9 + (hash << 6) + (y >> 2);
      cells.push({ x, y, filled: (hash >>> 0) % 100 < 46 });
    }
  }
  return cells;
}

function QrTile({ seed }: { seed: string }) {
  const size = 25;
  const cells = useMemo(() => qrPattern(seed, size), [seed]);
  return (
    <div
      aria-hidden="true"
      style={{
        width: 184,
        height: 184,
        margin: "0 auto",
        padding: 12,
        borderRadius: 18,
        background: "#fff",
        boxShadow: "0 10px 30px rgba(15, 23, 42, 0.12)",
        display: "grid",
        gridTemplateColumns: `repeat(${size}, 1fr)`,
        gridAutoRows: "1fr",
        gap: 1,
      }}
    >
      {cells.map((cell) => (
        <span
          key={`${cell.x}-${cell.y}`}
          style={{
            borderRadius: 1,
            background: cell.filled ? "#0e2b40" : "transparent",
          }}
        />
      ))}
    </div>
  );
}

function formatCountdown(seconds: number) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function DompetClient({ demoMode = true }: { demoMode?: boolean }) {
  const { state, topup, grantDemoPoints, redeem, withdraw } = useDemo();
  const [redeeming, setRedeeming] = useState(false);
  const [grantingPoints, setGrantingPoints] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("50000");
  const [withdrawing, setWithdrawing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState<"all" | "in" | "out" | "escrow" | "fee">("all");
  const [showAll, setShowAll] = useState(false);

  const [showTopup, setShowTopup] = useState(false);
  const [topupStage, setTopupStage] = useState<TopupStage>("form");
  const [topupAmount, setTopupAmount] = useState("50000");
  const [topupMethod, setTopupMethod] = useState<DemoTopupMethod>("qris");
  const [topupChannel, setTopupChannel] = useState("QRIS");
  const [topupOrderId, setTopupOrderId] = useState("");
  const [processing, setProcessing] = useState(false);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidBalance, setPaidBalance] = useState<number | undefined>();
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);

  const MIN_WITHDRAW = 10_000;
  const topupValue = Number(digitsOnly(topupAmount)) || 0;
  const filteredLedger = state.ledger.filter((entry) => filter === "all" || entry.tone === filter);
  const visibleLedger = showAll ? filteredLedger : filteredLedger.slice(0, 8);
  const FILTERS: { id: typeof filter; label: string }[] = [
    { id: "all", label: "Semua" },
    { id: "in", label: "Masuk" },
    { id: "out", label: "Keluar" },
    { id: "escrow", label: "Escrow" },
    { id: "fee", label: "Biaya" },
  ];

  useEffect(() => {
    if (!showTopup || topupStage !== "pay") return;
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showTopup, topupStage]);

  function openTopup() {
    setTopupStage("form");
    setTopupAmount("50000");
    setTopupMethod("qris");
    setTopupChannel("QRIS");
    setTopupOrderId("");
    setPaidAmount(0);
    setPaidBalance(undefined);
    setSecondsLeft(15 * 60);
    setShowTopup(true);
  }

  function closeTopup() {
    if (processing) return;
    setShowTopup(false);
  }

  function selectMethod(method: DemoTopupMethod) {
    setTopupMethod(method);
    setTopupChannel(DEMO_TOPUP_CHANNELS[method][0] ?? "QRIS");
  }

  function copyToClipboard(value: string, label: string) {
    navigator.clipboard
      ?.writeText(value)
      .then(() => toast.success(`${label} disalin.`))
      .catch(() => toast.error(`Gagal menyalin ${label.toLowerCase()}.`));
  }

  function continueTopup() {
    if (!topupValue || topupValue < DEMO_TOPUP_MIN_IDR || topupValue > DEMO_TOPUP_MAX_IDR) {
      toast.info(
        `Nominal top up antara ${formatRupiah(DEMO_TOPUP_MIN_IDR)} dan ${formatRupiah(DEMO_TOPUP_MAX_IDR)}.`,
      );
      return;
    }
    setTopupOrderId(`DEMO-${Date.now().toString(36).toUpperCase()}`);
    setSecondsLeft(15 * 60);
    setTopupStage("pay");
  }

  async function payTopup() {
    if (processing) return;
    setProcessing(true);
    try {
      const balance = await topup({
        amount: topupValue,
        method: topupMethod,
        channel: topupChannel,
        idempotencyKey: topupOrderId,
      });
      setPaidAmount(topupValue);
      setPaidBalance(balance);
      setTopupStage("success");
      toast.success(`Top up ${formatRupiah(topupValue)} berhasil.`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setProcessing(false);
    }
  }

  async function handleWithdraw() {
    if (withdrawing) return;
    const amount = Number(withdrawAmount.replace(/\D/g, ""));
    if (!amount || amount < MIN_WITHDRAW) {
      toast.info(`Minimal penarikan ${formatRupiah(MIN_WITHDRAW)}.`);
      return;
    }
    if (amount > state.balance) {
      toast.error("Saldo tidak cukup untuk penarikan ini.");
      return;
    }
    setWithdrawing(true);
    try {
      await withdraw(amount);
      toast.success("Penarikan diajukan. Dana sedang diproses ke rekeningmu.");
      setShowWithdraw(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setWithdrawing(false);
    }
  }

  async function handleRedeem() {
    if (redeeming) return;
    if (state.points < 500) {
      toast.info(`Kurang ${500 - state.points} poin lagi untuk menukar 500 poin.`);
      return;
    }
    setRedeeming(true);
    try {
      await redeem(500);
      toast.success("500 poin ditukar menjadi Rp5.000 saldo.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRedeeming(false);
    }
  }

  async function handleGrantPoints() {
    if (grantingPoints) return;
    setGrantingPoints(true);
    try {
      await grantDemoPoints(500);
      toast.success("500 poin demo ditambahkan. Coba tukar poin sekarang.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setGrantingPoints(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Dompet &amp; Poin</div>
          <div className="topbar-sub">Saldo, poin, dan riwayat transaksi</div>
        </div>
        <Badge variant="info" icon="bolt">
          {demoMode ? "Mode Simulasi" : "Saldo & Poin"}
        </Badge>
      </div>

      <div className="grid-2">
        <div className="stack-lg">
          <div className="balance-hero">
            <div className="balance-label">
              <Icon name="wallet" /> Saldo tersedia
            </div>
            <div className="balance-amount">{formatRupiah(state.balance)}</div>
            <div className="balance-escrow">
              <Icon name="lock" /> Dalam escrow: {formatRupiah(state.escrow)}
            </div>
            <div className="row gap-8 mt-16">
              {demoMode ? (
                <Button variant="white" size="sm" onClick={openTopup}>
                  <Icon name="plus" /> Top Up
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowWithdraw((value) => !value)}
              >
                <Icon name="arrow-right" /> Tarik Saldo
              </Button>
            </div>
          </div>

          {showWithdraw ? (
            <Card className="card--pad">
              <div className="card-head">
                <h2>Tarik saldo</h2>
                <Badge variant="info" icon="wallet">
                  Min {formatRupiah(MIN_WITHDRAW)}
                </Badge>
              </div>
              <label className="small muted" htmlFor="withdraw-amount">
                Nominal penarikan
              </label>
              <input
                id="withdraw-amount"
                className="input mt-8"
                inputMode="numeric"
                value={withdrawAmount}
                onChange={(event) => setWithdrawAmount(event.target.value)}
                placeholder="50000"
              />
              <div className="row--between small mt-8">
                <span className="muted">Saldo tersedia</span>
                <strong>{formatRupiah(state.balance)}</strong>
              </div>
              <div className="row gap-8 mt-12">
                <Button variant="ghost" size="sm" onClick={() => setShowWithdraw(false)}>
                  Batal
                </Button>
                <Button size="sm" className="grow" onClick={handleWithdraw} disabled={withdrawing}>
                  <Icon name="arrow-right" /> {withdrawing ? "Memproses…" : "Ajukan penarikan"}
                </Button>
              </div>
              <p className="tiny mt-8">
                {demoMode
                  ? "Mode demo: penarikan hanya simulasi. Saldo langsung berkurang dan tercatat di riwayat, tanpa transfer uang nyata."
                  : "Dana akan diteruskan ke rekening bank terverifikasi (Midtrans Iris). Pastikan data rekeningmu benar."}
              </p>
            </Card>
          ) : null}

          {state.creditLimit > 0 || state.creditDebt > 0 || state.codDebt > 0 ? (
            <Card className="card--pad">
              <div className="card-head">
                <h2>Limit &amp; Utang</h2>
                <Badge variant="info" icon="bolt">
                  Tanpa top-up
                </Badge>
              </div>
              <div className="row--between small">
                <span className="muted">Sisa limit</span>
                <strong>
                  {formatRupiah(state.creditRemaining)} / {formatRupiah(state.creditLimit)}
                </strong>
              </div>
              <div className="progress mt-8">
                <span
                  style={{
                    width: `${
                      state.creditLimit > 0
                        ? Math.min(100, (state.creditRemaining / state.creditLimit) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="row--between small mt-12">
                <span className="muted">Utang COD (komisi)</span>
                <strong>{formatRupiah(state.codDebt)}</strong>
              </div>
              <div className="row--between small mt-8">
                <span className="muted">Utang kredit escrow</span>
                <strong>{formatRupiah(state.creditDebt)}</strong>
              </div>
              <p className="tiny mt-8">
                Utang dipotong otomatis saat saldo/poin masuk. Isi saldo untuk mengurangi utang.
              </p>
            </Card>
          ) : null}

          <div className="points-hero">
            <div className="row--between">
              <div>
                <div
                  className="row gap-6"
                  style={{ fontSize: "0.7812rem", fontWeight: 600, opacity: 0.8 }}
                >
                  <Icon name="star-fill" className="icon--sm" /> Total poin kamu
                </div>
                <div className="points-big">
                  {state.points}{" "}
                  <span
                    style={{
                      fontSize: "0.875rem",
                      fontWeight: 600,
                      color: "var(--on-secondary-container)",
                    }}
                  >
                    poin
                  </span>
                </div>
              </div>
              <Button variant="gold" size="sm" onClick={handleRedeem} disabled={redeeming}>
                <Icon name="star-fill" /> Tukar Poin
              </Button>
            </div>
            <p className="tiny mt-8" style={{ color: "var(--on-secondary-container)" }}>
              100 poin = Rp1.000, minimal tukar 500 poin.{" "}
              <strong>
                {state.points >= 500 ? "Siap ditukar." : `Kurang ${500 - state.points} poin lagi.`}
              </strong>
            </p>
            {demoMode ? (
              <button
                type="button"
                onClick={handleGrantPoints}
                disabled={grantingPoints}
                style={{
                  marginTop: 8,
                  border: 0,
                  background: "transparent",
                  color: "var(--on-secondary-container)",
                  textDecoration: "underline",
                  cursor: grantingPoints ? "wait" : "pointer",
                  fontSize: "0.75rem",
                }}
              >
                {grantingPoints ? "Menambahkan…" : "+500 poin demo untuk uji tukar"}
              </button>
            ) : null}

            <div className="tier-track mt-16">
              <div className="tier-node is-done">
                <span className="tier-dot">
                  <Icon name="check" className="icon--sm" />
                </span>
                <span>Bronze</span>
              </div>
              <div className="tier-node is-current">
                <span className="tier-dot">
                  <Icon name="star-fill" className="icon--sm" />
                </span>
                <span>Silver</span>
              </div>
              <div className="tier-node">
                <span className="tier-dot">
                  <Icon name="star-fill" className="icon--sm" />
                </span>
                <span>Gold</span>
              </div>
            </div>
            <p className="tiny center" style={{ color: "var(--on-secondary-container)" }}>
              12 tugas lagi menuju level Gold
            </p>
          </div>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Riwayat transaksi</h2>
              <Button variant="ghost" size="sm" onClick={() => setShowFilters((value) => !value)}>
                <Icon name="filter" />{" "}
                {filter === "all" ? "Filter" : FILTERS.find((item) => item.id === filter)?.label}
              </Button>
            </div>
            {showFilters ? (
              <div className="row gap-6 mb-8" style={{ flexWrap: "wrap" }}>
                {FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`chip${filter === item.id ? " is-active" : ""}`}
                    style={{ minHeight: 32, padding: "0 12px", fontSize: "0.75rem" }}
                    onClick={() => {
                      setFilter(item.id);
                      setShowAll(false);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div>
              {visibleLedger.map((entry) => (
                <div className="tx-row" key={entry.id}>
                  <span className={`tx-ico tx-ico--${entry.tone}`}>
                    <Icon name={TX_ICON[entry.tone] ?? "payments"} />
                  </span>
                  <div className="grow">
                    <div className="tx-title">{entry.title}</div>
                    <div className="tx-sub">{entry.detail}</div>
                  </div>
                  <div className="right">
                    <div className={`tx-amount tx-amount--${entry.tone === "in" ? "in" : "out"}`}>
                      {entry.amount > 0 ? "+" : "−"}
                      {formatRupiah(Math.abs(entry.amount))}
                    </div>
                    <div className="tx-balance">{entry.status ?? entry.time}</div>
                  </div>
                </div>
              ))}
              {visibleLedger.length === 0 ? (
                <div className="empty" style={{ padding: "20px 8px" }}>
                  <div className="empty-icon">
                    <Icon name="payments" />
                  </div>
                  <h3>Belum ada transaksi</h3>
                  <p>Coba pilih filter lain atau selesaikan tugas pertamamu.</p>
                </div>
              ) : null}
            </div>
            {filteredLedger.length > 8 ? (
              <Button
                variant="ghost"
                size="sm"
                block
                className="mt-8"
                onClick={() => setShowAll((value) => !value)}
              >
                {showAll ? "Tampilkan lebih sedikit" : `Lihat semua (${filteredLedger.length})`}
              </Button>
            ) : null}
          </Card>
        </div>

        <aside className="stack sticky-col">
          <Card className="card--pad">
            <div className="card-head">
              <h2>Cara kerja saldo</h2>
              <Badge variant="success" icon="shield-check">
                Escrow
              </Badge>
            </div>
            <div className="stack-sm">
              <div className="row gap-10">
                <Badge variant="info">1</Badge>
                <span className="small">Dana Requester dikunci saat tugas diambil Solver.</span>
              </div>
              <div className="row gap-10">
                <Badge variant="info">2</Badge>
                <span className="small">Dana tetap aman sampai Requester konfirmasi selesai.</span>
              </div>
              <div className="row gap-10">
                <Badge variant="info">3</Badge>
                <span className="small">Upah cair + poin masuk dalam satu transaksi.</span>
              </div>
            </div>
          </Card>

          <Card className="card--pad">
            <div className="card-head">
              <h2>Tukar poin</h2>
              <Badge variant="gold">1 poin = Rp10</Badge>
            </div>
            <p className="tiny">Poin didapat dari setiap tugas selesai. Minimal tukar 500 poin.</p>
            <div className="row--between mt-12">
              <span className="small muted">Poin kamu</span>
              <strong>{state.points} poin</strong>
            </div>
            <div className="row--between mt-4">
              <span className="small muted">Nilai tukar</span>
              <strong>{formatRupiah(state.points * 10)}</strong>
            </div>
            <Button
              variant="gold"
              block
              className="mt-12"
              onClick={handleRedeem}
              disabled={redeeming}
            >
              <Icon name="star-fill" /> Tukar Poin
            </Button>
          </Card>

          <div className="notice notice--neutral">
            <Icon name="info" />
            <span>
              {demoMode
                ? "Top up di mode demo memakai pembayaran simulasi (QRIS, transfer, VA, e-wallet). Saldo langsung masuk ke akun demo tanpa uang nyata."
                : "Top-up asli akan tersedia lewat mitra pembayaran berlisensi setelah fase produksi."}
            </span>
          </div>
        </aside>
      </div>

      {showTopup ? (
        <div className="loc-overlay">
          <button type="button" className="loc-backdrop" aria-label="Tutup" onClick={closeTopup} />
          <div className="loc-dialog" role="dialog" aria-modal="true" aria-labelledby="topup-title">
            <div className="row--between" style={{ padding: "20px 20px 10px" }}>
              <div className="row gap-10">
                <span
                  className="job-icon"
                  style={{ background: "var(--secondary-container)", color: "var(--gold)" }}
                >
                  <Icon name="wallet" />
                </span>
                <div>
                  <h2 id="topup-title" style={{ fontSize: "1.1875rem" }}>
                    {topupStage === "success" ? "Top up berhasil" : "Top up saldo"}
                  </h2>
                  <div className="tiny">
                    {topupStage === "success"
                      ? "Saldo demo sudah bertambah"
                      : "Pembayaran simulasi — tanpa uang nyata"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--plain"
                onClick={closeTopup}
                aria-label="Tutup"
                disabled={processing}
              >
                <Icon name="x" />
              </button>
            </div>

            <div style={{ padding: "0 20px 20px", overflowY: "auto", flex: 1, minHeight: 0 }}>
              {topupStage === "form" ? (
                <div className="stack-lg">
                  <div className="notice notice--neutral" style={{ fontSize: "0.7812rem" }}>
                    <Icon name="info" />
                    <span>
                      Ini top up demo. Pilih metode, bayar secara simulasi, lalu saldo langsung
                      masuk ke dompet akun ini.
                    </span>
                  </div>

                  <div>
                    <label className="label" htmlFor="topup-amount">
                      Nominal top up
                    </label>
                    <input
                      id="topup-amount"
                      className="input mt-8"
                      inputMode="numeric"
                      value={topupAmount}
                      onChange={(event) => setTopupAmount(event.target.value)}
                      placeholder="50000"
                    />
                    <div className="row gap-6 mt-8" style={{ flexWrap: "wrap" }}>
                      {TOPUP_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`chip${topupValue === preset ? " is-active" : ""}`}
                          style={{ minHeight: 32, padding: "0 12px", fontSize: "0.75rem" }}
                          onClick={() => setTopupAmount(String(preset))}
                        >
                          {formatRupiah(preset)}
                        </button>
                      ))}
                    </div>
                    <p className="tiny mt-8">
                      Min {formatRupiah(DEMO_TOPUP_MIN_IDR)} · Maks{" "}
                      {formatRupiah(DEMO_TOPUP_MAX_IDR)}
                    </p>
                  </div>

                  <div>
                    <span className="label">Metode pembayaran</span>
                    <div className="stack-sm mt-8">
                      {DEMO_TOPUP_METHODS.map((method) => {
                        const active = topupMethod === method.id;
                        return (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => selectMethod(method.id)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              width: "100%",
                              padding: 12,
                              borderRadius: 14,
                              border: `1px solid ${active ? "var(--primary)" : "var(--line)"}`,
                              background: active ? "var(--primary-soft)" : "var(--surface)",
                              textAlign: "left",
                              cursor: "pointer",
                            }}
                          >
                            <span
                              className="job-icon"
                              style={{
                                background: active ? "var(--surface)" : "var(--subtle)",
                                color: "var(--primary-ink)",
                              }}
                            >
                              <Icon name={method.icon} />
                            </span>
                            <span className="grow">
                              <span className="strong" style={{ display: "block" }}>
                                {method.label}
                              </span>
                              <span className="tiny">{method.hint}</span>
                            </span>
                            {active ? (
                              <Badge variant="primary">
                                <Icon name="check" />
                              </Badge>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {DEMO_TOPUP_CHANNELS[topupMethod].length > 1 ? (
                    <div>
                      <span className="label">
                        {topupMethod === "ewallet" ? "Pilih e-wallet" : "Pilih bank"}
                      </span>
                      <div className="row gap-6 mt-8" style={{ flexWrap: "wrap" }}>
                        {DEMO_TOPUP_CHANNELS[topupMethod].map((channel) => (
                          <button
                            key={channel}
                            type="button"
                            className={`chip${topupChannel === channel ? " is-active" : ""}`}
                            style={{ minHeight: 34, padding: "0 14px", fontSize: "0.75rem" }}
                            onClick={() => setTopupChannel(channel)}
                          >
                            {channel}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <Button size="lg" block onClick={continueTopup}>
                    <Icon name="arrow-right" /> Lanjutkan pembayaran
                  </Button>
                </div>
              ) : null}

              {topupStage === "pay" ? (
                <div className="stack-lg">
                  <div
                    className="row--between"
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      background: "var(--subtle)",
                    }}
                  >
                    <div>
                      <div className="tiny">Total pembayaran</div>
                      <div className="strong" style={{ fontSize: "1.125rem" }}>
                        {formatRupiah(topupValue)}
                      </div>
                      <div className="tiny">
                        {demoTopupMethodLabel(topupMethod)} · {topupChannel}
                      </div>
                    </div>
                    <div className="right">
                      <div className="tiny">Selesaikan dalam</div>
                      <Badge variant={secondsLeft < 60 ? "danger" : "warning"} icon="clock">
                        {formatCountdown(secondsLeft)}
                      </Badge>
                    </div>
                  </div>

                  {topupMethod === "qris" ? (
                    <div className="center">
                      <QrTile seed={topupOrderId || "siapsuruh-demo"} />
                      <p className="small strong mt-12">Scan QRIS untuk membayar</p>
                      <p className="tiny">
                        Buka m-banking atau e-wallet, pilih QRIS, lalu scan kode di atas.
                      </p>
                    </div>
                  ) : null}

                  {topupMethod === "bank_transfer" ? (
                    <div className="stack-sm">
                      <p className="small strong">Transfer ke rekening berikut</p>
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 14,
                          border: "1px dashed var(--line)",
                          background: "var(--surface)",
                        }}
                      >
                        <div className="row--between small">
                          <span className="muted">Bank</span>
                          <strong>{topupChannel}</strong>
                        </div>
                        <div className="row--between small mt-8">
                          <span className="muted">Nomor rekening</span>
                          <span className="row gap-6">
                            <strong>8808 1234 5678 901</strong>
                            <button
                              type="button"
                              className="icon-btn icon-btn--plain"
                              aria-label="Salin nomor rekening"
                              onClick={() => copyToClipboard("8808123456789", "Nomor rekening")}
                            >
                              <Icon name="copy" />
                            </button>
                          </span>
                        </div>
                        <div className="row--between small mt-8">
                          <span className="muted">Atas nama</span>
                          <strong>Siapsuruh Demo</strong>
                        </div>
                      </div>
                      <p className="tiny">
                        Transfer tepat {formatRupiah(topupValue)}. Pada demo, kamu tidak perlu
                        benar-benar transfer.
                      </p>
                    </div>
                  ) : null}

                  {topupMethod === "virtual_account" ? (
                    <div className="stack-sm">
                      <p className="small strong">Nomor Virtual Account</p>
                      <div
                        style={{
                          padding: 16,
                          borderRadius: 14,
                          border: "1px dashed var(--line)",
                          background: "var(--surface)",
                          textAlign: "center",
                        }}
                      >
                        <div className="tiny">{topupChannel} Virtual Account</div>
                        <div className="row gap-6 center" style={{ justifyContent: "center" }}>
                          <span
                            className="strong"
                            style={{ fontSize: "1.25rem", letterSpacing: "0.08em" }}
                          >
                            8808 0812 3456 7890
                          </span>
                          <button
                            type="button"
                            className="icon-btn icon-btn--plain"
                            aria-label="Salin nomor virtual account"
                            onClick={() => copyToClipboard("8808081234567890", "Nomor VA")}
                          >
                            <Icon name="copy" />
                          </button>
                        </div>
                      </div>
                      <p className="tiny">
                        Masukkan nomor VA di m-banking, lalu bayar {formatRupiah(topupValue)}.
                      </p>
                    </div>
                  ) : null}

                  {topupMethod === "ewallet" ? (
                    <div className="stack-sm">
                      <p className="small strong">Bayar lewat {topupChannel}</p>
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 14,
                          border: "1px dashed var(--line)",
                          background: "var(--surface)",
                        }}
                      >
                        <div className="row--between small">
                          <span className="muted">Nomor tujuan</span>
                          <span className="row gap-6">
                            <strong>0812-3456-7890</strong>
                            <button
                              type="button"
                              className="icon-btn icon-btn--plain"
                              aria-label="Salin nomor e-wallet"
                              onClick={() => copyToClipboard("081234567890", "Nomor e-wallet")}
                            >
                              <Icon name="copy" />
                            </button>
                          </span>
                        </div>
                        <div className="row--between small mt-8">
                          <span className="muted">Atas nama</span>
                          <strong>Siapsuruh Demo</strong>
                        </div>
                      </div>
                      <p className="tiny">
                        Buka aplikasi {topupChannel}, kirim {formatRupiah(topupValue)} ke nomor di
                        atas.
                      </p>
                    </div>
                  ) : null}

                  <div className="row gap-8">
                    <Button
                      variant="outline"
                      size="lg"
                      className="grow"
                      onClick={() => setTopupStage("form")}
                      disabled={processing}
                    >
                      Kembali
                    </Button>
                    <Button size="lg" className="grow" onClick={payTopup} disabled={processing}>
                      <Icon name="check-circle" />
                      {processing ? "Memproses…" : "Simulasikan pembayaran"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {topupStage === "success" ? (
                <div className="stack-lg center">
                  <span
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 999,
                      display: "grid",
                      placeItems: "center",
                      background: "var(--success-container)",
                      color: "var(--success)",
                      margin: "8px auto 0",
                    }}
                  >
                    <Icon name="check-circle" size={36} />
                  </span>
                  <div>
                    <h3 style={{ fontSize: "1.125rem" }}>
                      {formatRupiah(paidAmount)} masuk ke dompet
                    </h3>
                    <p className="small muted mt-4">
                      Pembayaran simulasi {demoTopupMethodLabel(topupMethod)} berhasil.
                    </p>
                    <p className="tiny mt-4">
                      Saldo sekarang: <strong>{formatRupiah(paidBalance ?? state.balance)}</strong>
                    </p>
                  </div>
                  <Button size="lg" block onClick={closeTopup}>
                    <Icon name="check" /> Selesai
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
