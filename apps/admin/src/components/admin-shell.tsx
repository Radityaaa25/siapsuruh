import type { ReactNode } from "react";
import { AdminHeader } from "./admin-header";
import { AdminSidebar } from "./admin-sidebar";

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <>
      <AdminHeader />
      <div className="admin-layout">
        <AdminSidebar />
        <div>
          <main className="admin-main">{children}</main>
        </div>
      </div>
    </>
  );
}
