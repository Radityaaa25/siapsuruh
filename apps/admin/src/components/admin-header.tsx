import { Badge, Button, Icon, ThemeToggle } from "@siapsuruh/ui";
import Link from "next/link";
import { signOutAdmin } from "../app/actions";

type AdminHeaderProps = {
  email: string | null;
  role: string;
  assuranceLevel: string;
};

export function AdminHeader({ email, role, assuranceLevel }: AdminHeaderProps) {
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
      <div className="row gap-8">
        <Badge variant={assuranceLevel === "aal2" ? "success" : "warning"} icon="lock">
          MFA {assuranceLevel}
        </Badge>
        <span className="admin-badge">
          <Icon name="shield" /> {role}
        </span>
        {email ? <span className="tiny">{email}</span> : null}
        <ThemeToggle />
        <form action={signOutAdmin}>
          <Button type="submit" variant="ghost" size="sm" aria-label="Keluar" title="Keluar">
            <Icon name="logout" />
          </Button>
        </form>
      </div>
    </header>
  );
}
