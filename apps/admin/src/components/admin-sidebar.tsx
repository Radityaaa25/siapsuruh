"use client";

import { Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";

const futureSections = [
  { label: "Review", icon: "edit-note" },
  { label: "Laporan", icon: "bar-chart", href: "/reports" },
  { label: "Sengketa", icon: "gavel", href: "/disputes" },
  { label: "Pengguna", icon: "users", href: "/users" },
  { label: "Audit", icon: "history", href: "/audit" },
  { label: "Pengaturan", icon: "power", href: "/settings" },
] as const;

function NavigationItems() {
  const pathname = usePathname();

  return (
    <>
      <Link
        className={`nav-link${pathname === "/" ? " is-active" : ""}`}
        href="/"
        aria-current={pathname === "/" ? "page" : undefined}
      >
        <Icon name="shield" />
        <span>Ikhtisar</span>
      </Link>
      {futureSections.map((section) =>
        "href" in section ? (
          <Link
            className={`nav-link${pathname === section.href ? " is-active" : ""}`}
            href={section.href}
            key={section.label}
            aria-current={pathname === section.href ? "page" : undefined}
          >
            <Icon name={section.icon} />
            <span>{section.label}</span>
          </Link>
        ) : (
          <span
            className="nav-link"
            key={section.label}
            aria-disabled="true"
            title="Belum tersedia"
            style={{ cursor: "not-allowed", opacity: 0.55 }}
          >
            <Icon name={section.icon} />
            <span>{section.label}</span>
          </span>
        ),
      )}
    </>
  );
}

export function AdminSidebar() {
  return (
    <>
      <aside className="admin-side">
        <div className="side-label">Panel</div>
        <nav className="side-nav" aria-label="Navigasi admin">
          <NavigationItems />
        </nav>
        <div className="col gap-8" style={{ marginTop: "auto" }}>
          <p className="tiny">Akses panel dibatasi untuk admin dengan sesi MFA terverifikasi.</p>
        </div>
      </aside>
      <nav className="admin-nav" aria-label="Navigasi admin">
        <NavigationItems />
      </nav>
    </>
  );
}
