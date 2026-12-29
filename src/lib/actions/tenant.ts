"use server";

import { Prisma, Modality, Role, TenantStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { hashPassword } from "@/lib/auth";
import {
  createBarbershopSchema,
  updateBarbershopSchema,
  type CreateBarbershopInput,
  type UpdateBarbershopInput,
} from "@/lib/validations";
import { logAudit } from "@/lib/services/audit";
import { sanitizeTenantModules, type TenantModuleKey } from "@/lib/modules";

async function requireSuperadminAction() {
  const user = await getCurrentUser();
  if (!user || user.role !== "SUPERADMIN") {
    throw new AppError("No autorizado.", 403);
  }
  return user;
}

export async function createBarbershop(
  input: CreateBarbershopInput,
): Promise<ActionResult<{ tenantId: string }>> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const parsed = createBarbershopSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const d = parsed.data;

    const existingSlug = await prisma.tenant.findUnique({ where: { slug: d.slug } });
    if (existingSlug) throw new AppError("Ya existe una barbería con ese slug.");
    const existingEmail = await prisma.user.findUnique({
      where: { email: d.adminEmail.toLowerCase() },
    });
    if (existingEmail) throw new AppError("Ya existe un usuario con ese email.");

    const passwordHash = await hashPassword(d.adminPassword);

    const { tenant } = await prisma.$transaction(
      async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: d.name,
            slug: d.slug,
            modality: d.modality,
            phone: d.phone || null,
            whatsapp: d.whatsapp || null,
            address: d.address || null,
          },
        });
        const user = await tx.user.create({
          data: {
            email: d.adminEmail.toLowerCase(),
            passwordHash,
            name: d.adminName,
            lastName: d.adminLastName,
            phone: d.adminPhone || null,
            role: Role.ADMIN,
            tenantId: tenant.id,
          },
        });
        await tx.tenant.update({
          where: { id: tenant.id },
          data: { adminUserId: user.id },
        });
        await tx.tenantSettings.create({ data: { tenantId: tenant.id } });
        if (d.modality === "INDIVIDUAL") {
          await tx.barber.create({
            data: { tenantId: tenant.id, userId: user.id, isPrimary: true },
          });
        }
        return { tenant };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await logAudit({
      userId: actor.id,
      action: "tenant.create",
      entity: "Tenant",
      entityId: tenant.id,
      detail: { slug: d.slug, modality: d.modality },
    });

    return { tenantId: tenant.id };
  });
}

export async function updateBarbershop(
  input: UpdateBarbershopInput,
): Promise<ActionResult> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const parsed = updateBarbershopSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    }
    const d = parsed.data;

    const tenant = await prisma.tenant.findUnique({ where: { id: d.id } });
    if (!tenant) throw new AppError("Barbería no encontrada.", 404);

    const dup = await prisma.tenant.findFirst({
      where: { slug: d.slug, id: { not: d.id } },
    });
    if (dup) throw new AppError("Ya existe una barbería con ese slug.");

    await prisma.tenant.update({
      where: { id: d.id },
      data: {
        name: d.name,
        slug: d.slug,
        phone: d.phone || null,
        whatsapp: d.whatsapp || null,
        address: d.address || null,
      },
    });

    await logAudit({
      userId: actor.id,
      tenantId: tenant.id,
      action: "tenant.update",
      entity: "Tenant",
      entityId: tenant.id,
    });

    return {};
  });
}

export async function setBarbershopStatus(
  id: string,
  status: TenantStatus,
): Promise<ActionResult> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const tenant = await prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new AppError("Barbería no encontrada.", 404);
    await prisma.tenant.update({ where: { id }, data: { status } });
    await logAudit({
      userId: actor.id,
      tenantId: id,
      action: status === "ACTIVE" ? "tenant.activate" : "tenant.suspend",
      entity: "Tenant",
      entityId: id,
    });
    return {};
  });
}

/** Habilita o deshabilita los módulos contratados por la barbería. */
export async function setTenantModules(
  id: string,
  modules: TenantModuleKey[],
): Promise<ActionResult<{ modules: TenantModuleKey[] }>> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const tenant = await prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new AppError("Barbería no encontrada.", 404);

    const next = sanitizeTenantModules(modules);
    await prisma.tenant.update({
      where: { id },
      data: { modules: next },
    });
    await logAudit({
      userId: actor.id,
      tenantId: id,
      action: "tenant.modules",
      entity: "Tenant",
      entityId: id,
      detail: { from: tenant.modules, to: next },
    });
    return { modules: next };
  });
}

export async function deleteBarbershop(id: string): Promise<ActionResult> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const tenant = await prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new AppError("Barbería no encontrada.", 404);
    await prisma.tenant.delete({ where: { id } });
    await logAudit({
      userId: actor.id,
      action: "tenant.delete",
      entity: "Tenant",
      entityId: id,
      detail: { name: tenant.name, slug: tenant.slug },
    });
    return {};
  });
}

export async function changeModality(
  id: string,
  modality: Modality,
): Promise<ActionResult<{ pendingCount: number }>> {
  return run(async () => {
    const actor = await requireSuperadminAction();
    const tenant = await prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new AppError("Barbería no encontrada.", 404);
    if (tenant.modality === modality) return { pendingCount: 0 };

    if (tenant.modality === "MULTIPLE" && modality === "INDIVIDUAL") {
      const primary = await prisma.barber.findFirst({
        where: { tenantId: id, isPrimary: true },
      });
      const others = await prisma.barber.findMany({
        where: {
          tenantId: id,
          ...(primary ? { id: { not: primary.id } } : {}),
        },
      });
      const otherIds = others.map((b) => b.id);
      if (otherIds.length > 0) {
        const pending = await prisma.appointment.count({
          where: {
            tenantId: id,
            barberId: { in: otherIds },
            startsAt: { gte: new Date() },
            status: "PENDING",
          },
        });
        if (pending > 0) {
          throw new AppError(
            `Hay ${pending} turnos futuros asignados a otros barberos. Reasignalos antes de cambiar a modalidad individual.`,
            409,
          );
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.tenant.update({ where: { id }, data: { modality } });

      if (modality === "INDIVIDUAL") {
        const primary = await tx.barber.findFirst({
          where: { tenantId: id, isPrimary: true },
        });
        if (!primary) {
          const first = await tx.barber.findFirst({
            where: { tenantId: id },
            orderBy: { createdAt: "asc" },
          });
          if (first) {
            await tx.barber.update({
              where: { id: first.id },
              data: { isPrimary: true },
            });
          }
        }
      }
    });

    await logAudit({
      userId: actor.id,
      tenantId: id,
      action: "tenant.change_modality",
      entity: "Tenant",
      entityId: id,
      detail: { from: tenant.modality, to: modality },
    });

    return { pendingCount: 0 };
  });
}
