import { requireSuperadmin } from "@/lib/access";
import { AppShell } from "@/components/layout/app-shell";

export default async function SuperadminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSuperadmin();
  return (
    <AppShell
      variant="superadmin"
      user={{
        id: user.id,
        name: user.name,
        lastName: user.lastName,
        role: user.role,
        avatarUrl: user.avatarUrl,
      }}
      tenantName="Panel global"
    >
      {children}
    </AppShell>
  );
}
