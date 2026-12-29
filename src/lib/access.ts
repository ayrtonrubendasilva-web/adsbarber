import { redirect } from "next/navigation";
import type { Tenant, User } from "@prisma/client";
import { getSession } from "./auth";
import { prisma } from "./prisma";
import { AppError } from "./errors";
import {
  hasModule,
  tenantModuleLabel,
  type TenantModuleKey,
} from "./modules";

export type CurrentUser = User & { tenant: Tenant | null };

/**
 * Devuelve el usuario autenticado desde la base de datos (fuente de verdad),
 * o null si no hay sesión válida. Nunca confía en IDs enviados por el cliente.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  if (!session?.sub) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    include: { tenant: true },
  });
  if (!user) return null;
  if (user.status !== "ACTIVE") return null;

  return user;
}

/** Requiere autenticación. Redirige a /login si no la hay. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Requiere rol SUPERADMIN (panel global). */
export async function requireSuperadmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "SUPERADMIN") redirect("/panel");
  return user;
}

/**
 * Requiere un usuario de barbería (ADMIN o BARBER) con tenant asignado.
 * El tenant siempre se deriva del usuario autenticado, nunca de la URL.
 */
export async function requireTenantUser(): Promise<{
  user: CurrentUser;
  tenant: Tenant;
}> {
  const user = await requireUser();
  if (user.role === "SUPERADMIN") redirect("/superadmin");
  if (!user.tenant || user.tenant.status !== "ACTIVE") redirect("/login");
  return { user, tenant: user.tenant };
}

/** Requiere que la barbería tenga habilitado el módulo indicado (páginas). */
export async function requireTenantModule(module: TenantModuleKey): Promise<{
  user: CurrentUser;
  tenant: Tenant;
}> {
  const result = await requireTenantUser();
  if (!hasModule(result.tenant.modules, module)) redirect("/panel");
  return result;
}

/** Igual que requireTenantModule pero además exige rol ADMIN. */
export async function requireAdminModule(module: TenantModuleKey): Promise<{
  user: CurrentUser;
  tenant: Tenant;
}> {
  const result = await requireAdmin();
  if (!hasModule(result.tenant.modules, module)) redirect("/panel");
  return result;
}

/** Lanza AppError si el módulo no está habilitado (Server Actions / servicios). */
export function assertTenantModule(
  tenant: Pick<Tenant, "modules">,
  module: TenantModuleKey,
): void {
  if (!hasModule(tenant.modules, module)) {
    throw new AppError(
      `El módulo "${tenantModuleLabel(module)}" no está habilitado para esta barbería.`,
      403,
    );
  }
}

/** Para Server Actions: usuario de barbería (ADMIN o BARBER) o lanza AppError. */
export async function requireTenantActionUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("No autorizado.", 403);
  if (user.role === "SUPERADMIN")
    throw new AppError("Acción no disponible para el superadmin.", 403);
  if (!user.tenantId) throw new AppError("No tenés una barbería asignada.", 403);
  if (user.tenant?.status !== "ACTIVE")
    throw new AppError("La barbería está suspendida.", 403);
  return user;
}

/** Requiere rol ADMIN dentro de la barbería (redirige al panel si es barbero). */
export async function requireAdmin(): Promise<{
  user: CurrentUser;
  tenant: Tenant;
}> {
  const result = await requireTenantUser();
  if (result.user.role !== "ADMIN") redirect("/panel");
  return result;
}

/**
 * Devuelve el barberId del usuario si es BARBER (para scopear sus acciones),
 * o null si es ADMIN (sin restricción).
 */
export async function getBarberIdForUser(
  user: CurrentUser,
): Promise<string | null> {
  if (user.role !== "BARBER") return null;
  if (!user.tenantId) throw new AppError("No tenés una barbería asignada.", 403);
  const barber = await prisma.barber.findFirst({
    where: { tenantId: user.tenantId, userId: user.id },
  });
  if (!barber) throw new AppError("No tenés un perfil de barbero asignado.", 403);
  return barber.id;
}

/** Verifica que un BARBER solo opere sus propios turnos (no aplica a ADMIN). */
export async function assertBarberOwnsAppointment(
  user: CurrentUser,
  appointmentId: string,
): Promise<void> {
  if (user.role !== "BARBER") return;
  const barberId = await getBarberIdForUser(user);
  const appt = await prisma.appointment.findFirst({
    where: { id: appointmentId, tenantId: user.tenantId! },
  });
  if (!appt || appt.barberId !== barberId) {
    throw new AppError("No podés operar turnos de otros barberos.", 403);
  }
}
