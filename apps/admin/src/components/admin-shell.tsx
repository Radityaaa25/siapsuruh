import type { ReactNode } from "react";
import { AdminHeader } from "./admin-header";
import { AdminSidebar } from "./admin-sidebar";

type AdminShellProps = {
  children: ReactNode;
  email: string | null;
  role: string;
  assuranceLevel: string;
};

export function AdminShell({ children, email, role, assuranceLevel }: AdminShellProps) {
  return (
    <>
      <AdminHeader email={email} role={role} assuranceLevel={assuranceLevel} />
      <div className="admin-layout">
        <AdminSidebar />
        <div>
          <main className="admin-main">{children}</main>
        </div>
      </div>
    </>
  );
}
