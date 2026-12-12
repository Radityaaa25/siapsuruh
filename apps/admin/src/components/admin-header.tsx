import { Icon } from "@siapsuruh/ui";
import Link from "next/link";

export function AdminHeader() {
  return (
    <header className="admin-topbar">
      <Link className="brand" href="/" aria-label="Siapsuruh Admin">
        <span className="brand-mark">
          <Icon name="shield" />
        </span>
        <span className="brand-name">
          Siap<span>suruh</span>{" "}
          <span className="tiny" style={{ fontWeight: 600, color: "var(--muted)" }}>
            / Panel Admin
          </span>
        </span>
      </Link>
    </header>
  );
}
