import { AdminShell } from "@/components/admin-shell";
import { requireAdminSession } from "@/lib/auth/require-admin";

export default async function ProtectedAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await requireAdminSession();

  return (
    <AdminShell email={session.email} role={session.role} assuranceLevel={session.assuranceLevel}>
      {children}
    </AdminShell>
  );
}
