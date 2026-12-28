"use server";

import { prisma } from "@/lib/prisma";
import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { serviceSchema, type ServiceInput } from "@/lib/validations";
import { logAudit } from "@/lib/services/audit";

export async function createService(
  input: ServiceInput,
): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    const tenantId = user.tenantId!;

    const service = await prisma.service.create({
      data: {
        tenantId,
        name: d.name,
        description: d.description || null,
        price: d.price,
        durationMin: d.durationMin,
        category: d.category || null,
      },
    });

    await logAudit({
      tenantId,
      userId: user.id,
      action: "service.create",
      entity: "Service",
      entityId: service.id,
    });
    return { id: service.id };
  });
}

export async function updateService(input: ServiceInput): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    if (!d.id) throw new AppError("Falta el id del servicio.");
    const tenantId = user.tenantId!;

    await prisma.service.update({
      where: { id: d.id },
      data: {
        name: d.name,
        description: d.description || null,
        price: d.price,
        durationMin: d.durationMin,
        category: d.category || null,
      },
    });

    await logAudit({
      tenantId,
      userId: user.id,
      action: "service.update",
      entity: "Service",
      entityId: d.id,
    });
    return {};
  });
}

export async function toggleService(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const service = await prisma.service.findFirst({
      where: { id, tenantId: user.tenantId! },
    });
    if (!service) throw new AppError("Servicio no encontrado.", 404);

    await prisma.service.update({
      where: { id },
      data: { active: !service.active },
    });

    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: service.active ? "service.deactivate" : "service.activate",
      entity: "Service",
      entityId: id,
    });
    return {};
  });
}

export async function deleteService(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const service = await prisma.service.findFirst({
      where: { id, tenantId: user.tenantId! },
    });
    if (!service) throw new AppError("Servicio no encontrado.", 404);

    const used = await prisma.appointment.count({
      where: { serviceId: id, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
    });
    if (used > 0)
      throw new AppError(
        "No se puede eliminar: hay turnos asociados. Desactivalo en su lugar.",
        409,
      );

    await prisma.service.delete({ where: { id } });
    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "service.delete",
      entity: "Service",
      entityId: id,
    });
    return {};
  });
}
