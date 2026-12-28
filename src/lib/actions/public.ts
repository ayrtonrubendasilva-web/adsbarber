"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { publicBookingSchema, type PublicBookingInput } from "@/lib/validations";
import { createAppointment } from "@/lib/services/booking";
import { getTenantSettings } from "@/lib/services/settings";
import { findBarberForSlot, getAvailableSlots } from "@/lib/services/availability";
import { parseDateKey, minutesToTime } from "@/lib/utils";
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

export async function bookAppointmentAction(
  input: PublicBookingInput,
): Promise<ActionResult<{ appointmentId: string }>> {
  return run(async () => {
    const parsed = publicBookingSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const tenant = await prisma.tenant.findUnique({ where: { slug: d.slug } });
    if (!tenant || tenant.status !== "ACTIVE")
      throw new AppError("Barbería no disponible.", 404);

    const customer = await findOrCreateCustomer(tenant.id, d);

    const [h, m] = d.time.split(":").map(Number);
    const startsAt = parseDateKey(d.date);
    startsAt.setHours(h, m, 0, 0);

    const service = await prisma.service.findFirst({
      where: { id: d.serviceId, tenantId: tenant.id, active: true },
    });
    if (!service) throw new AppError("Servicio no disponible.", 404);
    const endsAt = new Date(startsAt.getTime() + service.durationMin * 60000);

    let barberId: string | null | undefined = d.barberId;
    if (!barberId) {
      barberId = await findBarberForSlot(tenant.id, service.id, {
        startsAt,
        endsAt,
      });
      if (!barberId)
        throw new AppError("No hay disponibilidad en ese horario.", 409);
    }

    const settings = await getTenantSettings(tenant.id);
    const appointment = await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: service.id,
      barberId,
      startsAt,
      source: "PUBLIC",
      autoConfirm: settings.autoConfirmPublic,
    });

    await logAudit({
      tenantId: tenant.id,
      action: "appointment.public_booking",
      entity: "Appointment",
      entityId: appointment.id,
    });

    return { appointmentId: appointment.id };
  });
}

export async function requestCutAction(input: {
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

/** Horarios disponibles para una fecha (página pública). */
export async function getAvailableSlotsAction(input: {
  slug: string;
  serviceId: string;
  barberId?: string;
  date: string;
}): Promise<ActionResult<{ times: string[] }>> {
  return run(async () => {
    const tenant = await prisma.tenant.findUnique({ where: { slug: input.slug } });
    if (!tenant || tenant.status !== "ACTIVE")
      throw new AppError("Barbería no disponible.", 404);

    const service = await prisma.service.findFirst({
      where: { id: input.serviceId, tenantId: tenant.id, active: true },
    });
    if (!service) throw new AppError("Servicio no disponible.", 404);

    const date = parseDateKey(input.date);
    const slots = await getAvailableSlots({
      tenantId: tenant.id,
      serviceDurationMin: service.durationMin,
      date,
      barberId: input.barberId,
      serviceId: service.id,
    });

    const times = slots.map((s) =>
      minutesToTime(s.startsAt.getHours() * 60 + s.startsAt.getMinutes()),
    );
    return { times };
  });
}
