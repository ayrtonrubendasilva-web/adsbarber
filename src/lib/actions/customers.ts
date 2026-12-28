"use server";

import { prisma } from "@/lib/prisma";
import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { customerSchema, type CustomerInput } from "@/lib/validations";
import { logAudit } from "@/lib/services/audit";

export async function createCustomer(
  input: CustomerInput,
): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    const tenantId = user.tenantId!;

    const existing = await prisma.customer.findFirst({
      where: { tenantId, dni: d.dni },
    });
    if (existing) throw new AppError("Ya existe un cliente con ese DNI.");

    const customer = await prisma.customer.create({
      data: {
        tenantId,
        name: d.name,
        lastName: d.lastName,
        dni: d.dni,
        whatsapp: d.whatsapp || null,
      },
    });

    await prisma.loyaltyCard.upsert({
      where: { customerId: customer.id },
      update: {},
      create: { tenantId, customerId: customer.id },
    });

    await logAudit({
      tenantId,
      userId: user.id,
      action: "customer.create",
      entity: "Customer",
      entityId: customer.id,
    });

    return { id: customer.id };
  });
}

export async function updateCustomer(input: CustomerInput): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    if (!d.id) throw new AppError("Falta el id del cliente.");
    const tenantId = user.tenantId!;

    const existing = await prisma.customer.findFirst({
      where: { tenantId, dni: d.dni, id: { not: d.id } },
    });
    if (existing) throw new AppError("Ya existe otro cliente con ese DNI.");

    await prisma.customer.update({
      where: { id: d.id },
      data: {
        name: d.name,
        lastName: d.lastName,
        dni: d.dni,
        whatsapp: d.whatsapp || null,
      },
    });

    await logAudit({
      tenantId,
      userId: user.id,
      action: "customer.update",
      entity: "Customer",
      entityId: d.id,
    });
    return {};
  });
}
