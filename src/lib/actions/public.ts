"use server";

import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { logAudit } from "@/lib/services/audit";
import {
  publicCustomerSchema,
  stampRequestSchema,
  type PublicCustomerInput,
  type StampRequestInput,
} from "@/lib/validations";

/** Encuentra o crea el cliente dentro de la barbería (DNI único por tenant). */
async function findOrCreateCustomer(tenantId: string, d: PublicCustomerInput) {
  const existing = await prisma.customer.findFirst({
    where: { tenantId, dni: d.dni },
  });
  if (existing) {
    if (d.whatsapp && existing.whatsapp !== d.whatsapp) {
      await prisma.customer.update({
        where: { id: existing.id },
        data: { whatsapp: d.whatsapp },
      });
    }
    return existing;
  }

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
  return customer;
}

/** El cliente solicita un sello (el barbero lo confirma y suma el sello). */
export async function requestStampAction(
  input: StampRequestInput,
): Promise<ActionResult> {
  return run(async () => {
    const parsed = stampRequestSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await prisma.tenant.findUnique({ where: { slug: d.slug } });
    if (!tenant || tenant.status !== "ACTIVE")
      throw new AppError("Barbería no disponible.", 404);

    const service = await prisma.service.findFirst({
      where: { id: d.serviceId, tenantId: tenant.id, active: true },
    });
    if (!service) throw new AppError("Servicio no disponible.", 404);

    const customer = await findOrCreateCustomer(tenant.id, d);

    const pending = await prisma.serviceRequest.findFirst({
      where: {
        tenantId: tenant.id,
        customerId: customer.id,
        serviceId: service.id,
        status: "PENDING",
      },
    });
    if (pending)
      throw new AppError(
        "Ya tenés una solicitud pendiente para ese servicio. Esperá a que tu barbero la confirme.",
        400,
      );

    await prisma.serviceRequest.create({
      data: {
        tenantId: tenant.id,
        customerId: customer.id,
        serviceId: service.id,
      },
    });

    await logAudit({
      tenantId: tenant.id,
      action: "servicerequest.public",
      entity: "ServiceRequest",
    });
    return {};
  });
}

/** Registra al cliente (o lo ingresa si su DNI ya existe) y devuelve su DNI. */
export async function registerPublicCustomerAction(
  input: PublicCustomerInput,
): Promise<ActionResult<{ dni: string }>> {
  return run(async () => {
    const parsed = publicCustomerSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await prisma.tenant.findUnique({ where: { slug: d.slug } });
    if (!tenant || tenant.status !== "ACTIVE")
      throw new AppError("Barbería no disponible.", 404);

    const customer = await findOrCreateCustomer(tenant.id, d);
    return { dni: customer.dni };
  });
}
