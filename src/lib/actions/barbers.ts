"use server";

import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { hashPassword } from "@/lib/auth";
import { barberSchema, type BarberInput } from "@/lib/validations";
import { logAudit } from "@/lib/services/audit";

export async function createBarber(input: BarberInput): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const tenantId = user.tenantId!;

    const parsed = barberSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (tenant?.modality === "INDIVIDUAL")
      throw new AppError(
        "Tu barbería está en modalidad individual. Para agregar barberos, cambiá a modalidad múltiple.",
        400,
      );

    const email = d.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } }))
      throw new AppError("Ya existe un usuario con ese email.");

    if (!d.password) throw new AppError("Contraseña requerida.");
    const passwordHash = await hashPassword(d.password);

    const serviceIds = await validateServiceIds(tenantId, d.serviceIds);

    await prisma.$transaction(
      async (tx) => {
        const u = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: d.name,
            lastName: d.lastName,
            phone: d.phone || null,
            role: Role.BARBER,
            tenantId,
          },
        });
        const barber = await tx.barber.create({
          data: { tenantId, userId: u.id, dni: d.dni || null },
        });
        if (serviceIds.length > 0) {
          await tx.barberService.createMany({
            data: serviceIds.map((sid) => ({
              tenantId,
              barberId: barber.id,
              serviceId: sid,
            })),
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await logAudit({
      tenantId,
      userId: user.id,
      action: "barber.create",
      entity: "Barber",
      detail: { email },
    });
    return {};
  });
}

async function validateServiceIds(tenantId: string, ids?: string[]) {
  if (!ids || ids.length === 0) return [];
  const services = await prisma.service.findMany({
    where: { id: { in: ids }, tenantId },
    select: { id: true },
  });
  return services.map((s) => s.id);
}

export async function updateBarber(input: BarberInput): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const tenantId = user.tenantId!;
    const parsed = barberSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    if (!d.id) throw new AppError("Falta el id del barbero.");

    const barber = await prisma.barber.findFirst({
      where: { id: d.id, tenantId },
      include: { user: true },
    });
    if (!barber) throw new AppError("Barbero no encontrado.", 404);

    const serviceIds = await validateServiceIds(tenantId, d.serviceIds);

    await prisma.$transaction(async (tx) => {
      if (barber.userId) {
        await tx.user.update({
          where: { id: barber.userId },
          data: {
            name: d.name,
            lastName: d.lastName,
            phone: d.phone || null,
          },
        });
      }
      await tx.barber.update({
        where: { id: barber.id },
        data: { dni: d.dni || null },
      });
      if (d.serviceIds !== undefined) {
        await tx.barberService.deleteMany({ where: { barberId: barber.id } });
        if (serviceIds.length > 0) {
          await tx.barberService.createMany({
            data: serviceIds.map((sid) => ({
              tenantId,
              barberId: barber.id,
              serviceId: sid,
            })),
          });
        }
      }
    });

    await logAudit({
      tenantId,
      userId: user.id,
      action: "barber.update",
      entity: "Barber",
      entityId: barber.id,
    });
    return {};
  });
}

export async function toggleBarber(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const barber = await prisma.barber.findFirst({
      where: { id, tenantId: user.tenantId! },
    });
    if (!barber) throw new AppError("Barbero no encontrado.", 404);

    await prisma.barber.update({
      where: { id },
      data: { active: !barber.active },
    });

    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: barber.active ? "barber.deactivate" : "barber.activate",
      entity: "Barber",
      entityId: id,
    });
    return {};
  });
}

export async function deleteBarber(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const barber = await prisma.barber.findFirst({
      where: { id, tenantId: user.tenantId! },
    });
    if (!barber) throw new AppError("Barbero no encontrado.", 404);

    const appointments = await prisma.appointment.count({ where: { barberId: id } });
    if (appointments > 0)
      throw new AppError(
        "No se puede eliminar: tiene turnos asociados. Desactivalo en su lugar.",
        409,
      );

    await prisma.$transaction(async (tx) => {
      if (barber.userId) {
        await tx.user.delete({ where: { id: barber.userId } });
      }
      await tx.barber.delete({ where: { id } });
    });

    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "barber.delete",
      entity: "Barber",
      entityId: id,
    });
    return {};
  });
}
