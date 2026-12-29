"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { hasModule } from "@/lib/modules";
import { logAudit } from "@/lib/services/audit";
import {
  createStampRequest,
  getStampReceipt,
  type StampReceipt,
} from "@/lib/services/stamp-requests";
import {
  clearPublicCustomerCookie,
  getPublicCustomerId,
  setPublicCustomerCookie,
} from "@/lib/public-session";
import {
  createStampRequestSchema,
  publicCustomerSchema,
  publicLoginSchema,
  type CreateStampRequestInput,
  type PublicCustomerInput,
  type PublicLoginInput,
} from "@/lib/validations";

async function getPublicTenant(slug: string) {
  const tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new AppError("Barbería no disponible.", 404);
  }
  if (!hasModule(tenant.modules, "FIDELIZACION")) {
    throw new AppError(
      "El módulo de Fidelización no está habilitado para esta barbería.",
      403,
    );
  }
  return tenant;
}

async function requireIdentifiedCustomerId(tenantId: string): Promise<string> {
  const customerId = await getPublicCustomerId(tenantId);
  if (!customerId) {
    throw new AppError(
      "Tu sesión expiró. Ingresá nuevamente con tu DNI para continuar.",
      401,
    );
  }
  const exists = await prisma.customer.findFirst({
    where: { id: customerId, tenantId },
    select: { id: true },
  });
  if (!exists) {
    await clearPublicCustomerCookie(tenantId);
    throw new AppError(
      "Tu identificación no es válida para esta barbería. Volvé a ingresar.",
      401,
    );
  }
  return customerId;
}

/** Registra un cliente nuevo en esta barbería y lo identifica. */
export async function registerPublicCustomerAction(
  input: PublicCustomerInput,
): Promise<ActionResult<{ dni: string }>> {
  return run(async () => {
    const parsed = publicCustomerSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await getPublicTenant(d.slug);

    const existing = await prisma.customer.findFirst({
      where: { tenantId: tenant.id, dni: d.dni },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        "Ya existe un cliente registrado con ese DNI en esta barbería. Ingresá con tu DNI.",
        409,
      );
    }

    try {
      const customer = await prisma.$transaction(async (tx) => {
        const created = await tx.customer.create({
          data: {
            tenantId: tenant.id,
            name: d.name,
            lastName: d.lastName,
            dni: d.dni,
            whatsapp: d.whatsapp?.trim() || null,
          },
        });
        await tx.loyaltyCard.upsert({
          where: { customerId: created.id },
          update: {},
          create: { tenantId: tenant.id, customerId: created.id },
        });
        return created;
      });
      await setPublicCustomerCookie(tenant.id, customer.id);
      await logAudit({
        tenantId: tenant.id,
        action: "customer.public_register",
        entity: "Customer",
        entityId: customer.id,
      });
      return { dni: customer.dni };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      ) {
        throw new AppError(
          "Ya existe un cliente registrado con ese DNI en esta barbería. Ingresá con tu DNI.",
          409,
        );
      }
      throw e;
    }
  });
}

/** Ingresa con DNI en esta barbería (identificación exclusiva de esta barbería). */
export async function loginPublicCustomerAction(
  input: PublicLoginInput,
): Promise<ActionResult> {
  return run(async () => {
    const parsed = publicLoginSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await getPublicTenant(d.slug);
    const customer = await prisma.customer.findFirst({
      where: { tenantId: tenant.id, dni: d.dni },
      select: { id: true },
    });
    if (!customer) {
      throw new AppError(
        "No encontramos un cliente con ese DNI en esta barbería. Registrate para empezar a sumar sellos.",
        404,
      );
    }
    await setPublicCustomerCookie(tenant.id, customer.id);
    return {};
  });
}

export async function logoutPublicCustomerAction(
  slug: string,
): Promise<ActionResult> {
  return run(async () => {
    const tenant = await prisma.tenant.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (tenant) await clearPublicCustomerCookie(tenant.id);
    return {};
  });
}

/** Vista previa del comprobante antes de solicitar el sello. */
export async function getStampReceiptAction(
  input: CreateStampRequestInput,
): Promise<ActionResult<StampReceipt>> {
  return run(async () => {
    const parsed = createStampRequestSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await getPublicTenant(d.slug);
    const customerId = await requireIdentifiedCustomerId(tenant.id);
    return getStampReceipt({
      tenantId: tenant.id,
      customerId,
      type: d.type,
      appointmentId: d.appointmentId,
      serviceId: d.serviceId,
      barberId: d.barberId,
    });
  });
}

/**
 * El cliente confirma el comprobante y crea una solicitud PENDIENTE.
 * No acredita ningún sello hasta que el barbero la confirme en el panel.
 */
export async function createStampRequestAction(
  input: CreateStampRequestInput,
): Promise<ActionResult<{ requestId: string; receipt: StampReceipt }>> {
  return run(async () => {
    const parsed = createStampRequestSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await getPublicTenant(d.slug);
    const customerId = await requireIdentifiedCustomerId(tenant.id);

    const result = await createStampRequest({
      tenantId: tenant.id,
      customerId,
      type: d.type,
      appointmentId: d.appointmentId,
      serviceId: d.serviceId,
      barberId: d.barberId,
    });

    await logAudit({
      tenantId: tenant.id,
      action: "servicerequest.public",
      entity: "ServiceRequest",
      entityId: result.requestId,
      detail: {
        customerId,
        type: d.type,
        appointmentId: d.appointmentId ?? null,
        serviceId: result.receipt.serviceId,
      },
    });

    return result;
  });
}
