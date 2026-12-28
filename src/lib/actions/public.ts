"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { logAudit } from "@/lib/services/audit";

/** Encuentra o crea el cliente dentro de la barbería (DNI único por tenant). */
async function findOrCreateCustomer(
  tenantId: string,
  d: { name: string; lastName: string; dni: string; whatsapp?: string },
) {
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
export async function requestStampAction(input: {
  slug: string;
  dni: string;
  name: string;
  lastName: string;
  whatsapp?: string;
  serviceId: string;
  barberId?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: input.slug } });
    if (!tenant || tenant.status !== "ACTIVE")
      throw new AppError("Barbería no disponible.", 404);

    const service = await prisma.service.findFirst({
      where: { id: input.serviceId, tenantId: tenant.id, active: true },
    });
    if (!service) throw new AppError("Servicio no disponible.", 404);

    const customer = await findOrCreateCustomer(tenant.id, {
      name: input.name,
      lastName: input.lastName,
      dni: input.dni,
      whatsapp: input.whatsapp,
    });

    await prisma.serviceRequest.create({
      data: {
        tenantId: tenant.id,
        customerId: customer.id,
        serviceId: service.id,
        barberId: input.barberId || null,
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

export async function registerPublicCustomerAction(input: {
  slug: string;
  name: string;
  lastName: string;
  dni: string;
  whatsapp?: string;
}): Promise<ActionResult> {
  const tenant = await prisma.tenant.findUnique({ where: { slug: input.slug } });
  if (!tenant) throw new AppError("Barbería no encontrada.", 404);

  const customer = await findOrCreateCustomer(tenant.id, input);
  redirect(`/b/${input.slug}/fidelizacion?dni=${encodeURIComponent(customer.dni)}`);
}
