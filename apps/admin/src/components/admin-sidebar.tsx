import { Icon } from "@siapsuruh/ui";
import Link from "next/link";

const futureSections = [
  { label: "Review", icon: "edit-note" },
  { label: "Laporan", icon: "bar-chart" },
  { label: "Sengketa", icon: "gavel" },
  { label: "Pengguna", icon: "users" },
  { label: "Audit", icon: "history" },
  { label: "Pengaturan", icon: "power" },
] as const;

function NavigationItems() {
  return (
    <>
      <Link className="nav-link is-active" href="/" aria-current="page">
        <Icon name="shield" />
        <span>Ikhtisar</span>
      </Link>
      {futureSections.map((section) => (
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
      ))}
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
          <p className="tiny">
            Fitur admin akan diaktifkan bertahap setelah akses dan keamanan disiapkan.
          </p>
        </div>
      </aside>
      <nav className="admin-nav" aria-label="Navigasi admin">
        <NavigationItems />
      </nav>
    </>
  );
}
