import { requireTenantUser } from "@/lib/access";
import { AppShell, type NavItem } from "@/components/layout/app-shell";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  CreditCard,
  Scissors,
  BarChart3,
  Settings,
  UserCog,
} from "lucide-react";

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, tenant } = await requireTenantUser();
  const isAdmin = user.role === "ADMIN";

  const items: NavItem[] = [
    { href: "/panel", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/panel/agenda", label: "Agenda", icon: CalendarDays },
    { href: "/panel/clientes", label: "Clientes", icon: Users },
    { href: "/panel/fidelizacion", label: "Fidelización", icon: CreditCard },
    ...(isAdmin
      ? [
          { href: "/panel/barberos", label: "Barberos", icon: UserCog },
          { href: "/panel/servicios", label: "Servicios", icon: Scissors },
          { href: "/panel/estadisticas", label: "Estadísticas", icon: BarChart3 },
          { href: "/panel/configuracion", label: "Configuración", icon: Settings },
        ]
      : []),
  ];

  return (
    <AppShell items={items} user={user} tenantName={tenant.name}>
      {children}
    </AppShell>
  );
}
