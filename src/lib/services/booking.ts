import {
  Prisma,
  type Appointment,
  type AppointmentSource,
  type AppointmentStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { toDateKey } from "@/lib/utils";
import { logAudit } from "./audit";

const MIN_DURATION = 5;
const MAX_DURATION = 480;

function assertValidDuration(durationMin: number) {
  if (
    !Number.isInteger(durationMin) ||
    durationMin < MIN_DURATION ||
    durationMin > MAX_DURATION
  ) {
    throw new AppError(
      `La duración debe estar entre ${MIN_DURATION} y ${MAX_DURATION} minutos.`,
      400,
    );
  }
}

/**
 * Valida que [startsAt, endsAt) esté dentro del horario laboral del barbero,
 * fuera del descanso y sin superponerse con bloqueos o días no laborables.
 * Solo se aplica a reservas hechas por el cliente (`source: "PUBLIC"`): el panel
 * (admin/barbero) puede agendar manualmente fuera del horario de atención.
 */
async function assertWithinSchedule(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string;
    barberId: string;
    startsAt: Date;
    endsAt: Date;
  },
) {
  const day = params.startsAt.getDay();
  const specific = await tx.workingHours.findFirst({
    where: {
      tenantId: params.tenantId,
      barberId: params.barberId,
      dayOfWeek: day,
    },
  });
  const general = await tx.workingHours.findFirst({
    where: { tenantId: params.tenantId, barberId: null, dayOfWeek: day },
  });
  const wh = specific ?? general;
  if (!wh) {
    throw new AppError(
      "El barbero no trabaja ese día según los horarios configurados.",
      400,
    );
  }

  const startMinutes =
    params.startsAt.getHours() * 60 + params.startsAt.getMinutes();
  const endMinutes =
    startMinutes +
    Math.round(
      (params.endsAt.getTime() - params.startsAt.getTime()) / 60000,
    );

  if (startMinutes < wh.openMinutes || endMinutes > wh.closeMinutes) {
    throw new AppError(
      "El turno queda fuera del horario de atención para esa duración.",
      400,
    );
  }

  if (
    wh.breakStartMinutes != null &&
    wh.breakEndMinutes != null &&
    endMinutes > wh.breakStartMinutes &&
    startMinutes < wh.breakEndMinutes
  ) {
    throw new AppError("El turno se superpone con el descanso del barbero.", 400);
  }

  const blocks = await tx.scheduleBlock.findMany({
    where: {
      tenantId: params.tenantId,
      date: toDateKey(params.startsAt),
      OR: [{ barberId: params.barberId }, { barberId: null }],
    },
  });
  if (blocks.some((b) => b.type !== "BLOCK")) {
    throw new AppError("Ese día está bloqueado (feriado o vacaciones).", 400);
  }
  const inBlock = blocks.some(
    (b) =>
      b.type === "BLOCK" &&
      b.startMinutes != null &&
      b.endMinutes != null &&
      endMinutes > b.startMinutes &&
      startMinutes < b.endMinutes,
  );
  if (inBlock) {
    throw new AppError(
      "El turno se superpone con un bloqueo horario configurado.",
      400,
    );
  }
}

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

/** Verifica que no exista superposición para un barbero (respetando el gap configurado). */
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
  const settings = await tx.tenantSettings.findUnique({
    where: { tenantId: params.tenantId },
    select: { slotGapMin: true },
  });
  const gapMs = (settings?.slotGapMin ?? 0) * 60000;

  const overlap = await tx.appointment.findFirst({
    where: {
      tenantId: params.tenantId,
      barberId: params.barberId,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startsAt: { lt: new Date(params.endsAt.getTime() + gapMs) },
      endsAt: { gt: new Date(params.startsAt.getTime() - gapMs) },
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
    },
  });
  if (overlap) {
    throw new AppError(
      "El turno se superpone con otro turno agendado para ese barbero.",
      409,
    );
  }
}

export async function createAppointment(input: {
  tenantId: string;
  /** Cliente existente/vinculado por DNI. Puede ser null si es un turno con nombre suelto. */
  customerId?: string | null;
  /** Nombre y apellido sueltos (sin ficha de cliente) cuando no hay DNI. */
  guestName?: string | null;
  guestLastName?: string | null;
  serviceId: string;
  barberId: string;
  startsAt: Date;
  /** Duración específica de este turno; si se omite usa la del servicio. */
  durationMin?: number;
  source: AppointmentSource;
  notes?: string;
  /** Compatibilidad: los turnos siempre inician Pendiente. */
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

  const customer = input.customerId
    ? await prisma.customer.findFirst({
        where: { id: input.customerId, tenantId: input.tenantId },
      })
    : null;
  if (input.customerId && !customer) {
    throw new AppError("Cliente no encontrado.", 404);
  }

  const guestName = input.guestName?.trim() ?? "";
  const guestLastName = input.guestLastName?.trim() ?? "";
  if (!customer) {
    if (guestName.length < 2 || guestLastName.length < 2) {
      throw new AppError("Ingresá nombre y apellido para el turno.", 400);
    }
  }

  const durationMin = input.durationMin ?? service.durationMin;
  assertValidDuration(durationMin);

  // No se pueden agendar turnos en días que ya pasaron (hoy sí se permite).
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (input.startsAt < startOfToday) {
    throw new AppError("No se pueden agendar turnos en fechas pasadas.", 400);
  }

  const endsAt = new Date(input.startsAt.getTime() + durationMin * 60000);
  // Estados simplificados: todos los turnos nuevos inician Pendientes.
  const status: AppointmentStatus = "PENDING";

  const appointment = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        // Los clientes que reservan solos deben respetar el horario de atención;
        // el panel (admin/barbero) puede agendar fuera de ese horario.
        if (input.source === "PUBLIC") {
          await assertWithinSchedule(tx, {
            tenantId: input.tenantId,
            barberId: input.barberId,
            startsAt: input.startsAt,
            endsAt,
          });
        }
        await assertNoOverlap(tx, {
          tenantId: input.tenantId,
          barberId: input.barberId,
          startsAt: input.startsAt,
          endsAt,
        });
        return tx.appointment.create({
          data: {
            tenantId: input.tenantId,
            customerId: customer?.id ?? null,
            guestName: customer ? null : guestName,
            guestLastName: customer ? null : guestLastName,
            serviceId: input.serviceId,
            barberId: input.barberId,
            startsAt: input.startsAt,
            endsAt,
            price: service.price,
            durationMin,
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
    detail: {
      barberId: input.barberId,
      serviceId: input.serviceId,
      durationMin,
      linkedCustomer: !!customer,
    },
  });

  return appointment;
}

export async function rescheduleAppointment(input: {
  tenantId: string;
  appointmentId: string;
  startsAt?: Date;
  serviceId?: string;
  barberId?: string;
  /** Nueva duración del turno; si se omite conserva la actual (o la del servicio si cambió). */
  durationMin?: number;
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

  const serviceChanged = serviceId !== appt.serviceId;
  const durationMin =
    input.durationMin ?? (serviceChanged ? service.durationMin : appt.durationMin);
  assertValidDuration(durationMin);

  // Se puede editar un turno pasado sin moverlo de fecha/hora, pero no reubicarlo
  // en una fecha u hora que ya pasó.
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (
    startsAt.getTime() !== appt.startsAt.getTime() &&
    startsAt < startOfToday
  ) {
    throw new AppError("No se pueden agendar turnos en fechas pasadas.", 400);
  }

  const endsAt = new Date(startsAt.getTime() + durationMin * 60000);

  const updated = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        // Reasignación desde el panel (admin/barbero): puede quedar fuera del
        // horario de atención, pero nunca superponerse con otro turno.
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
            durationMin,
            price: serviceChanged ? service.price : appt.price,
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

// Estados que se pueden fijar manualmente sin finalizar el turno.
// "Finalizado" se logra únicamente con completeAppointment (Asistió + sello).
const MANUAL_STATUSES: AppointmentStatus[] = ["PENDING", "CANCELLED", "NO_SHOW"];

export async function setAppointmentStatus(input: {
  tenantId: string;
  appointmentId: string;
  status: AppointmentStatus;
  userId?: string;
}): Promise<Appointment> {
  if (!MANUAL_STATUSES.includes(input.status)) {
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

/** Elimina un turno que todavía no fue finalizado ni tiene solicitudes de sello. */
export async function deleteAppointment(input: {
  tenantId: string;
  appointmentId: string;
  userId?: string;
}): Promise<void> {
  const appt = await prisma.appointment.findFirst({
    where: { id: input.appointmentId, tenantId: input.tenantId },
    include: {
      visit: { select: { id: true } },
      serviceRequest: { select: { id: true, status: true } },
    },
  });
  if (!appt) throw new AppError("Turno no encontrado.", 404);
  if (appt.status === "COMPLETED" || appt.visit) {
    throw new AppError("No se puede eliminar un turno finalizado.", 400);
  }
  if (appt.serviceRequest) {
    throw new AppError(
      appt.serviceRequest.status === "PENDING"
        ? "Este turno tiene una solicitud de sello pendiente. Confirmala o rechazala antes de eliminarlo."
        : "Este turno tiene una solicitud de sello asociada y no se puede eliminar.",
      409,
    );
  }

  await prisma.appointment.delete({ where: { id: appt.id } });

  await logAudit({
    tenantId: input.tenantId,
    userId: input.userId ?? null,
    action: "appointment.delete",
    entity: "Appointment",
    entityId: appt.id,
    detail: { startsAt: appt.startsAt, status: appt.status },
  });
}
