"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./icon";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

type NavItem = {
  href: string;
  label: string;
  icon: IconName | string;
  match?: string;
  badge?: string | number;
};

const MAIN: NavItem[] = [
  { href: "/beranda", label: "Beranda", icon: "home" },
  { href: "/peta", label: "Peta", icon: "map" },
  { href: "/tugasku", label: "Tugasku", icon: "clipboard" },
  { href: "/chat", label: "Chat", icon: "message" },
  { href: "/dompet", label: "Dompet", icon: "wallet" },
  { href: "/profil", label: "Profil", icon: "user" },
];

const BOTTOM: NavItem[] = [
  { href: "/beranda", label: "Beranda", icon: "home" },
  { href: "/peta", label: "Peta", icon: "map" },
  { href: "/tugas/baru", label: "Posting", icon: "plus", match: "/tugas/baru" },
  { href: "/tugasku", label: "Tugasku", icon: "clipboard" },
  { href: "/profil", label: "Profil", icon: "user" },
];

function isActive(pathname: string, item: NavItem) {
  const target = item.match ?? item.href;
  return pathname === target || pathname.startsWith(`${target}/`);
}

export function AppShell({
  children,
  className,
  user = { name: "Rani Putri", meta: "Silver · Dago" },
  balance = "Rp120.000",
  points = 480,
  unread = 3,
  taskCount = 0,
  noBottom = false,
  onSignOut,
}: {
  children: ReactNode;
  className?: string;
  user?: { name: string; meta?: string; initials?: string; avatarUrl?: string };
  balance?: string;
  points?: number;
  unread?: number;
  taskCount?: number;
  noBottom?: boolean;
  onSignOut?: () => void;
}) {
  const pathname = usePathname();
  const initials =
    user.initials ??
    user.name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2);

  return (
    <>
      <div className="viewport">
        <aside className="sidebar" aria-label="Navigasi utama">
          <Logo />
          <nav className="side-nav">
            {MAIN.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn("nav-link", isActive(pathname, item) && "is-active")}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.href === "/tugasku" && taskCount > 0 ? (
                  <span className="nav-badge">{taskCount}</span>
                ) : null}
              </Link>
            ))}
            <Link
              href="/tugas/baru"
              className={cn("nav-link", pathname.startsWith("/tugas/baru") && "is-active")}
            >
              <Icon name="plus" />
              <span>Posting Tugas</span>
            </Link>
          </nav>

          <div className="side-label">Akun</div>
          <nav className="side-nav">
            <Link
              href="/notifikasi"
              className={cn("nav-link", pathname === "/notifikasi" && "is-active")}
            >
              <Icon name="bell" />
              <span>Notifikasi</span>
              {unread > 0 ? <span className="nav-badge">{unread}</span> : null}
            </Link>
            <Link
              href="/profil#pengaturan"
              className={cn("nav-link", pathname === "/profil" && "is-active")}
            >
              <Icon name="settings" />
              <span>Pengaturan</span>
            </Link>
            <Link href="/kebijakan-privasi" className="nav-link">
              <Icon name="shield-check" />
              <span>Privasi & Keamanan</span>
            </Link>
            <ThemeToggle variant="row" />
          </nav>

          <div className="side-balance">
            <span className="row gap-6">
              <Icon name="wallet" />
              {balance}
            </span>
            <Link href="/dompet" aria-label="Buka dompet">
              <Icon name="chevron-right" />
            </Link>
          </div>
          <div className="side-user">
            <span
              className="avatar"
              style={
                user.avatarUrl
                  ? {
                      backgroundImage: `url(${user.avatarUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      color: "transparent",
                    }
                  : undefined
              }
            >
              {initials}
            </span>
            <div className="grow">
              <div className="u-name">{user.name}</div>
              <div className="u-meta">{user.meta ?? `${points} poin`}</div>
            </div>
            {onSignOut ? (
              <button
                type="button"
                className="icon-btn icon-btn--plain"
                aria-label="Keluar"
                onClick={onSignOut}
              >
                <Icon name="logout" />
              </button>
            ) : (
              <Link href="/masuk" className="icon-btn icon-btn--plain" aria-label="Keluar">
                <Icon name="logout" />
              </Link>
            )}
          </div>
        </aside>

        <main className={cn("page", className)}>{children}</main>
      </div>

      {noBottom ? null : (
        <nav className="bottom-nav" aria-label="Navigasi bawah">
          {BOTTOM.map((item) =>
            item.href === "/tugas/baru" ? (
              <Link key={item.href} href={item.href} className="bnav-item">
                <span className="bnav-post">
                  <Icon name="plus" />
                </span>
                <span className="bnav-post-label">{item.label}</span>
              </Link>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={cn("bnav-item", isActive(pathname, item) && "is-active")}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.href === "/tugasku" && taskCount > 0 ? (
                  <span className="bnav-badge">{taskCount}</span>
                ) : null}
              </Link>
            ),
          )}
        </nav>
      )}
    </>
  );
}
