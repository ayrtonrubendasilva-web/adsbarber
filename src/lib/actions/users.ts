"use server";

import { Prisma, Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { hashPassword } from "@/lib/auth";
import {
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from "@/lib/validations";
import { logAudit } from "@/lib/services/audit";

export async function createUser(input: CreateUserInput): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor) throw new AppError("No autorizado.", 403);
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    let tenantId: string | null = null;
    if (actor.role === "SUPERADMIN") {
      tenantId = d.tenantId ?? null;
      if (d.role === "ADMIN" && !tenantId)
        throw new AppError("Seleccioná una barbería.");
    } else if (actor.role === "ADMIN") {
      if (d.role !== "BARBER") throw new AppError("No autorizado.", 403);
      tenantId = actor.tenantId;
    } else {
      throw new AppError("No autorizado.", 403);
    }

    const email = d.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } }))
      throw new AppError("Ya existe un usuario con ese email.");

    const passwordHash = await hashPassword(d.password);
    await prisma.$transaction(
      async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: d.name,
            lastName: d.lastName,
            phone: d.phone || null,
            role: d.role,
            tenantId,
          },
        });
        if (d.role === "BARBER" && tenantId) {
          await tx.barber.create({ data: { tenantId, userId: user.id } });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await logAudit({
      userId: actor.id,
      tenantId,
      action: "user.create",
      entity: "User",
      detail: { email, role: d.role },
    });
    return {};
  });
}

export async function updateUser(input: UpdateUserInput): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor || actor.role !== "SUPERADMIN")
      throw new AppError("No autorizado.", 403);
    const parsed = updateUserSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const target = await prisma.user.findUnique({ where: { id: d.id } });
    if (!target) throw new AppError("Usuario no encontrado.", 404);

    if (target.id === actor.id && d.role !== "SUPERADMIN") {
      throw new AppError("No podés cambiar tu propio rol.", 400);
    }
    if (target.role === "SUPERADMIN" && d.role !== "SUPERADMIN") {
      const superadmins = await prisma.user.count({
        where: { role: "SUPERADMIN", status: "ACTIVE" },
      });
      if (superadmins <= 1) {
        throw new AppError("No se puede quitar el rol al último superadmin.", 400);
      }
    }

    const dup = await prisma.user.findFirst({
      where: { email: d.email.toLowerCase(), id: { not: d.id } },
    });
    if (dup) throw new AppError("Ya existe un usuario con ese email.");

    await prisma.user.update({
      where: { id: d.id },
      data: {
        name: d.name,
        lastName: d.lastName,
        email: d.email.toLowerCase(),
        phone: d.phone || null,
        role: d.role,
      },
    });

    await logAudit({
      userId: actor.id,
      tenantId: target.tenantId,
      action: "user.update",
      entity: "User",
      entityId: d.id,
    });
    return {};
  });
}

export async function setUserStatus(
  id: string,
  status: UserStatus,
): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor) throw new AppError("No autorizado.", 403);

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new AppError("Usuario no encontrado.", 404);

    if (id === actor.id && status === "INACTIVE") {
      throw new AppError("No podés desactivar tu propia cuenta.", 400);
    }

    // Un admin de barbería solo puede desactivar barberos de su propio tenant
    if (actor.role === "ADMIN") {
      if (target.tenantId !== actor.tenantId || target.role !== "BARBER")
        throw new AppError("No autorizado.", 403);
    }
    if (actor.role === "BARBER") throw new AppError("No autorizado.", 403);

    await prisma.user.update({ where: { id }, data: { status } });
    await logAudit({
      userId: actor.id,
      tenantId: target.tenantId,
      action: status === "ACTIVE" ? "user.activate" : "user.deactivate",
      entity: "User",
      entityId: id,
    });
    return {};
  });
}

export async function resetPassword(input: {
  id: string;
  password: string;
}): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor) throw new AppError("No autorizado.", 403);

    const target = await prisma.user.findUnique({ where: { id: input.id } });
    if (!target) throw new AppError("Usuario no encontrado.", 404);

    if (actor.role === "ADMIN") {
      if (target.tenantId !== actor.tenantId || target.role !== "BARBER")
        throw new AppError("No autorizado.", 403);
    }
    if (actor.role === "BARBER") throw new AppError("No autorizado.", 403);

    const parsed = resetPasswordSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Contraseña inválida");

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.user.update({
      where: { id: input.id },
      data: { passwordHash },
    });

    await logAudit({
      userId: actor.id,
      tenantId: target.tenantId,
      action: "user.reset_password",
      entity: "User",
      entityId: input.id,
    });
    return {};
  });
}
