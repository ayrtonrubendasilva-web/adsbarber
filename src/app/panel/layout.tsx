import { requireTenantUser } from "@/lib/access";
import { AppShell } from "@/components/layout/app-shell";

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, tenant } = await requireTenantUser();
  return (
    <AppShell
      variant="panel"
      user={{
        id: user.id,
        name: user.name,
        lastName: user.lastName,
        role: user.role,
        avatarUrl: user.avatarUrl,
      }}
      tenantName={tenant.name}
      modules={tenant.modules}
    >
      {children}
    </AppShell>
  );
}
