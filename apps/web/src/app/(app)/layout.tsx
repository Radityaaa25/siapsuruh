import { DemoProvider } from "@/components/demo-provider";
import { WebShell } from "@/components/web-shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <WebShell>{children}</WebShell>
    </DemoProvider>
  );
}
