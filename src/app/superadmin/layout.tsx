import { requireSuperadmin } from "@/lib/access";
import { AppShell, type NavItem } from "@/components/layout/app-shell";
import {
  LayoutDashboard,
  Building2,
  Users,
  CreditCard,
  ScrollText,
} from "lucide-react";

const items: NavItem[] = [
  { href: "/superadmin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/superadmin/barberias", label: "Barberías", icon: Building2 },
  { href: "/superadmin/usuarios", label: "Usuarios", icon: Users },
  { href: "/superadmin/planes", label: "Planes", icon: CreditCard },
  { href: "/superadmin/auditoria", label: "Auditoría", icon: ScrollText },
];

export default async function SuperadminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSuperadmin();
  return (
    <AppShell items={items} user={user} tenantName="Panel global">
      {children}
    </AppShell>
  );
}
