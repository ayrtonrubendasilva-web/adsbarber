import {
  Prisma,
  type Appointment,
  type AppointmentSource,
  type AppointmentStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { logAudit } from "./audit";

/** Detecta errores de serialización de Prisma (conflicto bajo concurrencia). */
function isP2034(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034"
  );
}

/** Reintenta la transacción ante un conflicto de serialización (doble reserva). */
async function withSerializableRetry<T>(fn: () => Promise<T>): Promise<T> {
  const MAX = 3;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt < MAX && isP2034(e)) continue;
      throw e;
    }
  }
}

/** Verifica que no exista superposición para un barbero (estado activo). */
async function assertNoOverlap(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string;
    barberId: string;
    startsAt: Date;
    endsAt: Date;
    excludeId?: string;
  },
) {
  const overlap = await tx.appointment.findFirst({
    where: {
      tenantId: params.tenantId,
      barberId: params.barberId,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startsAt: { lt: params.endsAt },
      endsAt: { gt: params.startsAt },
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
    },
  });
  if (overlap) {
    throw new AppError("El horario ya no está disponible para ese barbero.", 409);
  }
}

export async function createAppointment(input: {
  tenantId: string;
  customerId: string;
  serviceId: string;
  barberId: string;
  startsAt: Date;
  source: AppointmentSource;
  notes?: string;
  autoConfirm?: boolean;
  userId?: string;
}): Promise<Appointment> {
  const service = await prisma.service.findFirst({
    where: { id: input.serviceId, tenantId: input.tenantId, active: true },
  });
  if (!service) throw new AppError("Servicio no disponible.", 404);

  const barber = await prisma.barber.findFirst({
    where: { id: input.barberId, tenantId: input.tenantId },
  });
  if (!barber) throw new AppError("Barbero no encontrado.", 404);
  if (!barber.active) throw new AppError("Este barbero no acepta reservas.", 400);

  // En modalidad múltiple, el barbero debe realizar el servicio (si tiene asignaciones)
  const tenant = await prisma.tenant.findUnique({ where: { id: input.tenantId } });
  if (tenant?.modality === "MULTIPLE") {
    const assigned = await prisma.barberService.findFirst({
      where: { barberId: barber.id, serviceId: service.id },
    });
    if (!assigned) {
      throw new AppError("El barbero seleccionado no realiza ese servicio.", 400);
    }
  }

  const customer = await prisma.customer.findFirst({
    where: { id: input.customerId, tenantId: input.tenantId },
  });
  if (!customer) throw new AppError("Cliente no encontrado.", 404);

  const endsAt = new Date(input.startsAt.getTime() + service.durationMin * 60000);
  const status: AppointmentStatus =
    input.source === "PUBLIC"
      ? input.autoConfirm
        ? "CONFIRMED"
        : "PENDING"
      : "CONFIRMED";

  const appointment = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        await assertNoOverlap(tx, {
          tenantId: input.tenantId,
          barberId: input.barberId,
          startsAt: input.startsAt,
          endsAt,
        });
        return tx.appointment.create({
          data: {
            tenantId: input.tenantId,
            customerId: input.customerId,
            serviceId: input.serviceId,
            barberId: input.barberId,
            startsAt: input.startsAt,
            endsAt,
            price: service.price,
            durationMin: service.durationMin,
            status,
            source: input.source,
            notes: input.notes,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );

  await logAudit({
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    action: "appointment.create",
    entity: "Appointment",
    entityId: appointment.id,
    detail: { barberId: input.barberId, serviceId: input.serviceId },
  });

  return appointment;
}

export async function rescheduleAppointment(input: {
  tenantId: string;
  appointmentId: string;
  startsAt?: Date;
  serviceId?: string;
  barberId?: string;
  notes?: string;
  userId?: string;
}): Promise<Appointment> {
  const appt = await prisma.appointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId },
  });
  if (!appt) throw new AppError("Turno no encontrado.", 404);
  if (["COMPLETED", "CANCELLED", "NO_SHOW"].includes(appt.status)) {
    throw new AppError("No se puede modificar este turno.", 400);
  }

  const serviceId = input.serviceId ?? appt.serviceId;
  const barberId = input.barberId ?? appt.barberId;
  const startsAt = input.startsAt ?? appt.startsAt;

  const service = await prisma.service.findFirst({
    where: { id: serviceId, tenantId: input.tenantId },
  });
  if (!service) throw new AppError("Servicio no encontrado.", 404);

  if (input.barberId && input.barberId !== appt.barberId) {
    const barber = await prisma.barber.findFirst({
      where: { id: barberId, tenantId: input.tenantId },
    });
    if (!barber?.active) throw new AppError("El barbero no acepta reservas.", 400);
  }

  // En modalidad múltiple, el barbero debe realizar el servicio.
  const tenant = await prisma.tenant.findUnique({
    where: { id: input.tenantId },
  });
  if (tenant?.modality === "MULTIPLE") {
    const assigned = await prisma.barberService.findFirst({
      where: { barberId, serviceId },
    });
    if (!assigned) {
      throw new AppError("El barbero seleccionado no realiza ese servicio.", 400);
    }
  }

  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60000);

  const updated = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        await assertNoOverlap(tx, {
          tenantId: input.tenantId,
          barberId,
          startsAt,
          endsAt,
          excludeId: appt.id,
        });
        return tx.appointment.update({
          where: { id: appt.id },
          data: {
            startsAt,
            endsAt,
            serviceId,
            barberId,
            durationMin: service.durationMin,
            price: service.price,
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );

  await logAudit({
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    action: "appointment.reschedule",
    entity: "Appointment",
    entityId: appt.id,
  });

  return updated;
}

const NON_COMPLETED_STATUSES: AppointmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
  "CANCELLED",
  "NO_SHOW",
];

export async function setAppointmentStatus(input: {
  tenantId: string;
  appointmentId: string;
  status: AppointmentStatus;
  userId?: string;
}): Promise<Appointment> {
  if (!NON_COMPLETED_STATUSES.includes(input.status)) {
    throw new AppError("Estado no permitido.", 400);
  }

  const appt = await prisma.appointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId },
  });
  if (!appt) throw new AppError("Turno no encontrado.", 404);
  if (appt.status === "COMPLETED") {
    throw new AppError("Este turno ya fue finalizado.", 400);
  }
  if (appt.status === "CANCELLED" || appt.status === "NO_SHOW") {
    throw new AppError("No se puede modificar un turno cancelado o ausente.", 400);
  }

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: { status: input.status },
  });

  await logAudit({
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    action: `appointment.${input.status.toLowerCase()}`,
    entity: "Appointment",
    entityId: appt.id,
  });

  return updated;
}
