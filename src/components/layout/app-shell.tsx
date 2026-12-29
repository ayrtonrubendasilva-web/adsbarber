"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Menu,
  X,
  LogOut,
  Sun,
  Moon,
  ChevronsUpDown,
  LayoutDashboard,
  Building2,
  Users,
  CreditCard,
  ScrollText,
  CalendarDays,
  Scissors,
  BarChart3,
  Settings,
  UserCog,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import type { Role } from "@prisma/client";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/components/theme-provider";
import { InstallAppButton } from "@/components/install-app-button";
import { logoutAction } from "@/lib/actions/auth";

export type ShellUser = {
  id: string;
  name: string;
  lastName: string;
  role: Role;
  avatarUrl?: string | null;
};

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

function buildNav(
  variant: "superadmin" | "panel",
  role: Role,
  modules?: string[],
): NavItem[] {
  if (variant === "superadmin") {
    return [
      { href: "/superadmin", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/superadmin/barberias", label: "Barberías", icon: Building2 },
      { href: "/superadmin/usuarios", label: "Usuarios", icon: Users },
      { href: "/superadmin/planes", label: "Planes", icon: CreditCard },
      { href: "/superadmin/auditoria", label: "Auditoría", icon: ScrollText },
    ];
  }

  const has = (key: string) => !modules || modules.includes(key);
  const items: NavItem[] = [
    { href: "/panel", label: "Dashboard", icon: LayoutDashboard, exact: true },
  ];
  if (has("AGENDA")) {
    items.push({ href: "/panel/agenda", label: "Agenda", icon: CalendarDays });
  }
  if (has("CLIENTES")) {
    items.push({ href: "/panel/clientes", label: "Clientes", icon: Users });
  }
  if (has("FIDELIZACION")) {
    items.push({ href: "/panel/fidelizacion", label: "Fidelización", icon: CreditCard });
  }
  if (role === "ADMIN") {
    items.push(
      { href: "/panel/barberos", label: "Barberos", icon: UserCog },
      { href: "/panel/servicios", label: "Servicios", icon: Scissors },
    );
    if (has("ESTADISTICAS")) {
      items.push({ href: "/panel/estadisticas", label: "Estadísticas", icon: BarChart3 });
    }
    items.push({ href: "/panel/configuracion", label: "Configuración", icon: Settings });
  }
  return items;
}

function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({
  variant,
  user,
  tenantName,
  modules,
  children,
}: {
  variant: "superadmin" | "panel";
  user: ShellUser;
  tenantName?: string;
  modules?: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const { theme, toggle } = useTheme();
  const items = buildNav(variant, user.role, modules);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 border-b px-4">
        <Logo size="sm" />
        {tenantName && (
          <span className="truncate text-xs font-medium text-muted-foreground">
            {tenantName}
          </span>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => {
          const active = isActive(item, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <item.icon className="h-[18px] w-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Cerrar sesión
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* Sidebar escritorio */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-sidebar lg:block">
        {sidebar}
      </aside>

      {/* Sidebar móvil */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 animate-slide-up bg-sidebar shadow-xl">
            <button
              className="absolute right-3 top-4 rounded-md p-1 text-muted-foreground hover:bg-accent"
              onClick={() => setOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {/* Contenido */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/80 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2">
              <Logo size="sm" showText={false} className="lg:hidden" />
              <span className="hidden text-sm text-muted-foreground sm:block">
                {tenantName ?? "ADS BARBER"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <InstallAppButton className="hidden sm:inline-flex" />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              title="Cambiar tema"
            >
              {theme === "dark" ? (
                <Sun className="h-[18px] w-[18px]" />
              ) : (
                <Moon className="h-[18px] w-[18px]" />
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-accent">
                  <Avatar className="h-8 w-8">
                    {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
                    <AvatarFallback>
                      {initials(user.name, user.lastName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden text-left sm:block">
                    <div className="text-sm font-medium leading-none">
                      {user.name} {user.lastName}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {ROLE_LABELS[user.role]}
                    </div>
                  </div>
                  <ChevronsUpDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  {user.name} {user.lastName}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {ROLE_LABELS[user.role]}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <form action={logoutAction} className="w-full">
                    <button
                      type="submit"
                      className="flex w-full items-center gap-2 text-destructive"
                    >
                      <LogOut className="h-4 w-4" /> Cerrar sesión
                    </button>
                  </form>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
