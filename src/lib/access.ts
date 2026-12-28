import { redirect } from "next/navigation";
import type { Tenant, User } from "@prisma/client";
import { getSession } from "./auth";
import { prisma } from "./prisma";
import { AppError } from "./errors";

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
