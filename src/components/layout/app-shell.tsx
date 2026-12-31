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
import { NotificationToggle } from "@/components/notification-toggle";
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
  const logoutFormRef = React.useRef<HTMLFormElement>(null);
  const { theme, toggle } = useTheme();
  const items = buildNav(variant, user.role, modules);
  const canNotify =
    variant === "panel" &&
    user.role !== "SUPERADMIN" &&
    (!modules || modules.includes("AGENDA"));
  const fullName = `${user.name} ${user.lastName}`.trim();

  // Cerrar el menú móvil al navegar.
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Bloquear el scroll del fondo y cerrar con Escape mientras el menú está abierto.
  React.useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2 border-b px-4 pr-12">
        <Logo size="sm" />
        {tenantName && (
          <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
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
              aria-current={active ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors sm:py-2",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <item.icon className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-2 border-t p-3 pb-safe">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <Avatar className="h-8 w-8 shrink-0">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
            <AvatarFallback>{initials(user.name, user.lastName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium leading-tight">
              {fullName}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {ROLE_LABELS[user.role]}
            </div>
          </div>
        </div>
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive sm:py-2"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Cerrar sesión
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      {/* Sidebar escritorio */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-sidebar lg:block">
        {sidebar}
      </aside>

      {/* Sidebar móvil */}
      {open && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <div
            className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-slide-in-left bg-sidebar shadow-2xl">
            <button
              type="button"
              aria-label="Cerrar menú"
              className="absolute right-2.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {/* Contenido */}
      <div className="flex min-h-dvh min-w-0 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b bg-background/85 px-3 pt-[env(safe-area-inset-top)] backdrop-blur sm:min-h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              onClick={() => setOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex min-w-0 items-center gap-2">
              <Logo size="sm" showText={false} className="shrink-0 lg:hidden" />
              <span className="hidden truncate text-sm text-muted-foreground sm:block">
                {tenantName ?? "ADS BARBER"}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <InstallAppButton className="hidden sm:inline-flex" />
            {canNotify && <NotificationToggle />}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              title="Cambiar tema"
              aria-label="Cambiar tema"
            >
              {theme === "dark" ? (
                <Sun className="h-[18px] w-[18px]" />
              ) : (
                <Moon className="h-[18px] w-[18px]" />
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-accent sm:px-2"
                  aria-label="Menú de usuario"
                >
                  <Avatar className="h-8 w-8">
                    {user.avatarUrl && <AvatarImage src={user.avatarUrl} />}
                    <AvatarFallback>
                      {initials(user.name, user.lastName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden text-left sm:block">
                    <div className="text-sm font-medium leading-none">
                      {fullName}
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
                  {fullName}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {ROLE_LABELS[user.role]}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={(e) => {
                    e.preventDefault();
                    logoutFormRef.current?.requestSubmit();
                  }}
                >
                  <LogOut className="h-4 w-4" /> Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <form ref={logoutFormRef} action={logoutAction} className="hidden" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-3 pb-10 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
