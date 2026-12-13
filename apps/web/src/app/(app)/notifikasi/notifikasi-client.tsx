"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import type { Notification } from "@/lib/types";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const TONE_STYLE: Record<Notification["tone"], { bg: string; color: string }> = {
  primary: { bg: "var(--primary-soft)", color: "var(--primary-ink)" },
  success: { bg: "var(--success-container)", color: "var(--success)" },
  warning: { bg: "var(--warning-container)", color: "var(--warning)" },
  info: { bg: "var(--info-container)", color: "var(--info)" },
  danger: { bg: "var(--danger-container)", color: "var(--danger)" },
};

const MONEY_ICONS = new Set(["payments", "wallet", "star-fill", "sparkles"]);

export function NotifikasiClient() {
  const { state, markRead, markAllRead, unread } = useDemo();
  const [filter, setFilter] = useState("semua");
  const [marking, setMarking] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setInstalled(Boolean(standalone));

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function handleInstall() {
    if (!installEvent) {
      toast.info(
        "Browser ini belum menawarkan pemasangan otomatis. Di iOS: Bagikan → Tambah ke Home Screen.",
      );
      return;
    }
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    setInstallEvent(null);
    if (outcome === "accepted") {
      setInstalled(true);
      toast.success("Siapsuruh dipasang ke layar utama.");
    }
  }

  const handleRead = (id: string) => {
    void markRead(id).catch((error) => toast.error(errorMessage(error)));
  };
  const handleAllRead = () => {
    if (marking) return;
    setMarking(true);
    void markAllRead()
      .catch((error) => toast.error(errorMessage(error)))
      .finally(() => setMarking(false));
  };

  const shown = useMemo(
    () =>
      state.notifications.filter((item) => {
        if (filter === "semua") return true;
        const money = MONEY_ICONS.has(item.icon);
        if (filter === "uang") return money;
        return !money;
      }),
    [state.notifications, filter],
  );
  const today = shown.filter((item) => !item.time.toLowerCase().includes("kemarin"));
  const yesterday = shown.filter((item) => item.time.toLowerCase().includes("kemarin"));

  function renderItem(item: Notification) {
    const style = TONE_STYLE[item.tone];
    const content = (
      <>
        <span className="notif-ico" style={{ background: style.bg, color: style.color }}>
          <Icon name={item.icon} />
        </span>
        <div className="grow">
          <div className="row--between">
            <div className="notif-title">{item.title}</div>
            {!item.read ? <span className="unread-dot" /> : null}
          </div>
          <div className="notif-body">{item.body}</div>
          <div className="notif-time">{item.time}</div>
        </div>
      </>
    );

    if (item.href) {
      return (
        <Link
          key={item.id}
          href={item.href}
          className={`notif-item${item.read ? "" : " is-unread"}`}
          onClick={() => handleRead(item.id)}
        >
          {content}
        </Link>
      );
    }
    return (
      <button
        key={item.id}
        type="button"
        className={`notif-item${item.read ? "" : " is-unread"}`}
        style={{ width: "100%", border: 0, background: "transparent", textAlign: "left" }}
        onClick={() => handleRead(item.id)}
      >
        {content}
      </button>
    );
  }

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/beranda" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div className="row gap-8">
            <div className="topbar-title" style={{ fontSize: "1.125rem" }}>
              Notifikasi
            </div>
            {unread > 0 ? <Badge variant="primary">{unread}</Badge> : null}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={handleAllRead} disabled={marking}>
          <Icon name="check" /> Tandai dibaca
        </Button>
      </div>

      {installed ? null : (
        <Card
          className="card--pad mb-16"
          style={{ background: "var(--primary-soft)", borderColor: "transparent" }}
        >
          <div className="row gap-10">
            <span style={{ color: "var(--primary-ink)" }}>
              <Icon name="install-mobile" />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: "0.875rem" }}>
                Untuk notifikasi push, pasang Siapsuruh ke Home Screen
              </div>
              <div className="tiny">
                {installEvent
                  ? "Ketuk Pasang untuk menambahkan ke layar utama."
                  : "Di iOS, push hanya aktif setelah aplikasi dipasang (Bagikan → Tambah ke Home Screen)."}
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={handleInstall}>
              Pasang
            </Button>
          </div>
        </Card>
      )}

      <div className="chip-row mb-16">
        {[
          ["semua", "Semua"],
          ["tugas", "Tugas"],
          ["uang", "Uang & poin"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`chip${filter === value ? " is-active" : ""}`}
            onClick={() => setFilter(value ?? "semua")}
          >
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card className="empty">
          <div className="empty-icon">
            <Icon name="bell" />
          </div>
          <h3>Tidak ada notifikasi</h3>
          <p>Semua informasi tugas dan pembayaran akan muncul di sini.</p>
        </Card>
      ) : (
        <Card style={{ overflow: "hidden" }}>
          {today.length > 0 ? <div className="notif-group-label">Hari ini</div> : null}
          {today.map(renderItem)}
          {yesterday.length > 0 ? <div className="notif-group-label">Kemarin</div> : null}
          {yesterday.map(renderItem)}
        </Card>
      )}

      <p className="tiny center mt-16">Notifikasi in-app tetap muncul meski push dimatikan.</p>
    </>
  );
}
