"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";

const TX_ICON: Record<string, string> = {
  in: "arrow-right",
  out: "arrow-right",
  escrow: "lock",
  fee: "payments",
};

export function DompetClient({ demoMode = true }: { demoMode?: boolean }) {
  const { state, topup, redeem, withdraw } = useDemo();
  const [redeeming, setRedeeming] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("50000");
  const [withdrawing, setWithdrawing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState<"all" | "in" | "out" | "escrow" | "fee">("all");
  const [showAll, setShowAll] = useState(false);

  const MIN_WITHDRAW = 10_000;
  const filteredLedger = state.ledger.filter((entry) => filter === "all" || entry.tone === filter);
  const visibleLedger = showAll ? filteredLedger : filteredLedger.slice(0, 8);
  const FILTERS: { id: typeof filter; label: string }[] = [
    { id: "all", label: "Semua" },
    { id: "in", label: "Masuk" },
    { id: "out", label: "Keluar" },
    { id: "escrow", label: "Escrow" },
    { id: "fee", label: "Biaya" },
  ];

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
                <Button
                  variant="white"
                  size="sm"
                  onClick={() => {
                    topup(50_000);
                    toast.success("Top up demo Rp50.000 berhasil.");
                  }}
                >
                  <Icon name="plus" /> Top-up Demo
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
                Dana akan diteruskan ke rekening bank terverifikasi (Midtrans Iris). Pastikan data
                rekeningmu benar.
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
              Top-up asli akan tersedia lewat mitra pembayaran berlisensi setelah fase produksi.
            </span>
          </div>
        </aside>
      </div>
    </>
  );
}
