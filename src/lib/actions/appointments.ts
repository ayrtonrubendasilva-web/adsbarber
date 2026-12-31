"use server";

import {
  requireTenantActionUser,
  getBarberIdForUser,
  assertBarberOwnsAppointment,
  assertTenantModule,
} from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  createAppointment,
  deleteAppointment,
  rescheduleAppointment,
  setAppointmentStatus,
} from "@/lib/services/booking";
import { completeAppointment } from "@/lib/services/cuts";
import { resolveOrCreateCustomerByDni } from "@/lib/services/customers";
import {
  getAgendaSlots,
  getDayFreeSlots,
  isBarberFree,
} from "@/lib/services/availability";
import {
  agendaSlotsSchema,
  appointmentCreateSchema,
  appointmentRescheduleSchema,
  dayFreeSlotsSchema,
  manualSlotCheckSchema,
  type AppointmentCreateInput,
  type AppointmentRescheduleInput,
} from "@/lib/validations";
import { parseDateKey } from "@/lib/utils";
import type { AppointmentStatus } from "@prisma/client";

export async function createAppointmentAction(
  input: AppointmentCreateInput,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    const parsed = appointmentCreateSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    // Validar fecha pasada antes de crear un cliente nuevo en línea.
    const [h, m] = d.time.split(":").map(Number);
    const startsAt = parseDateKey(d.date);
    startsAt.setHours(h, m, 0, 0);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    if (startsAt < startOfToday) {
      throw new AppError("No se pueden agendar turnos en fechas pasadas.", 400);
    }

    // Solo nombre y apellido: si no hay DNI no se crea ficha de cliente.
    // Si se ingresa DNI, se vincula un cliente existente de esta barbería o se crea uno nuevo.
    let customerId: string | null = null;
    const dni = d.dni?.trim() ?? "";
    if (dni) {
      if (dni.length < 4) throw new AppError("DNI inválido.", 400);
      const customer = await resolveOrCreateCustomerByDni({
        tenantId: user.tenantId!,
        name: d.name,
        lastName: d.lastName,
        dni,
        whatsapp: d.whatsapp || null,
      });
      customerId = customer.id;
    }

    // Un barbero solo puede agendar para sí mismo.
    const ownBarberId = await getBarberIdForUser(user);
    const barberId = ownBarberId ?? d.barberId;

    await createAppointment({
      tenantId: user.tenantId!,
      customerId,
      guestName: customerId ? null : d.name,
      guestLastName: customerId ? null : d.lastName,
      serviceId: d.serviceId,
      barberId,
      startsAt,
      durationMin: d.durationMin,
      source: "MANUAL",
      notes: d.notes,
      userId: user.id,
    });
    return {};
  });
}

export async function rescheduleAppointmentAction(
  input: AppointmentRescheduleInput,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    const parsed = appointmentRescheduleSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    await assertBarberOwnsAppointment(user, d.id);

    // Un barbero no puede reasignar el turno a otro barbero.
    const ownBarberId = await getBarberIdForUser(user);
    const barberId = ownBarberId ?? d.barberId;

    let startsAt: Date | undefined;
    if (d.date && d.time) {
      const [h, m] = d.time.split(":").map(Number);
      startsAt = parseDateKey(d.date);
      startsAt.setHours(h, m, 0, 0);
    }
    await rescheduleAppointment({
      tenantId: user.tenantId!,
      appointmentId: d.id,
      startsAt,
      serviceId: d.serviceId,
      barberId,
      durationMin: d.durationMin,
      notes: d.notes,
      userId: user.id,
    });
    return {};
  });
}

/**
 * Bloques libres del día para el tablero de agenda (vista Día).
 * Si no se envía barberId, devuelve la unión de disponibilidad de los barberos activos.
 */
export async function getDayFreeSlotsAction(input: {
  date: string;
  durationMin: number;
  barberId?: string;
}): Promise<
  ActionResult<{
    slots: { startsAt: string; endsAt: string; barberId: string }[];
  }>
> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const parsed = dayFreeSlotsSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    // Un barbero solo ve su propia disponibilidad.
    const ownBarberId = await getBarberIdForUser(user);
    let barberId: string | undefined = ownBarberId ?? undefined;

    if (!barberId && d.barberId) {
      const barber = await prisma.barber.findFirst({
        where: { id: d.barberId, tenantId: user.tenantId!, active: true },
      });
      if (!barber) throw new AppError("Barbero no disponible.", 404);
      barberId = barber.id;
    }

    const slots = await getDayFreeSlots({
      tenantId: user.tenantId!,
      date: parseDateKey(d.date),
      durationMin: d.durationMin,
      barberId,
    });

    return {
      slots: slots.map((s) => ({
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        barberId: s.barberId,
      })),
    };
  });
}

/**
 * Verifica que un horario esté libre de superposiciones para el barbero.
 * No restringe horario laboral: el panel (admin/barbero) puede agendar fuera
 * del horario de atención; solo se controla que no choque con otro turno.
 */
export async function checkAppointmentTimeAction(input: {
  barberId: string;
  date: string;
  time: string;
  durationMin: number;
  excludeAppointmentId?: string;
}): Promise<ActionResult<{ available: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    // Un barbero solo consulta su propia disponibilidad.
    const ownBarberId = await getBarberIdForUser(user);
    const parsed = manualSlotCheckSchema.safeParse({
      ...input,
      barberId: ownBarberId ?? input.barberId,
    });
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const barber = await prisma.barber.findFirst({
      where: { id: d.barberId, tenantId: user.tenantId!, active: true },
    });
    if (!barber) throw new AppError("Barbero no disponible.", 404);

    let excludeId: string | undefined;
    if (d.excludeAppointmentId) {
      const existing = await prisma.appointment.findFirst({
        where: { id: d.excludeAppointmentId, tenantId: user.tenantId! },
        select: { id: true },
      });
      excludeId = existing?.id;
    }

    const [h, m] = d.time.split(":").map(Number);
    const startsAt = parseDateKey(d.date);
    startsAt.setHours(h, m, 0, 0);

    const available = await isBarberFree({
      tenantId: user.tenantId!,
      barberId: d.barberId,
      startsAt,
      durationMin: d.durationMin,
      excludeAppointmentId: excludeId,
    });

    return { available };
  });
}

/** Horarios disponibles para el alta/edición de un turno (según horarios y duración). */
export async function getAgendaSlotsAction(input: {
  barberId: string;
  date: string;
  durationMin: number;
  excludeAppointmentId?: string;
  includeTime?: string;
}): Promise<ActionResult<{ slots: { startsAt: string; endsAt: string }[] }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    // Un barbero solo consulta su propia disponibilidad.
    const ownBarberId = await getBarberIdForUser(user);
    const parsed = agendaSlotsSchema.safeParse({
      ...input,
      barberId: ownBarberId ?? input.barberId,
    });
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    const barberId = d.barberId;

    const barber = await prisma.barber.findFirst({
      where: { id: barberId, tenantId: user.tenantId!, active: true },
    });
    if (!barber) throw new AppError("Barbero no disponible.", 404);

    let excludeId: string | undefined;
    if (d.excludeAppointmentId) {
      const existing = await prisma.appointment.findFirst({
        where: { id: d.excludeAppointmentId, tenantId: user.tenantId! },
        select: { id: true },
      });
      excludeId = existing?.id;
    }

    let includeMinutes: number | undefined;
    if (d.includeTime) {
      const [h, m] = d.includeTime.split(":").map(Number);
      includeMinutes = h * 60 + m;
    }

    const slots = await getAgendaSlots({
      tenantId: user.tenantId!,
      barberId,
      date: parseDateKey(d.date),
      durationMin: d.durationMin,
      excludeAppointmentId: excludeId,
      includeMinutes,
    });

    return {
      slots: slots.map((s) => ({
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
      })),
    };
  });
}

export async function setAppointmentStatusAction(input: {
  id: string;
  status: AppointmentStatus;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    await assertBarberOwnsAppointment(user, input.id);
    await setAppointmentStatus({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      status: input.status,
      userId: user.id,
    });
    return {};
  });
}

/** Elimina un turno (Borrar). */
export async function deleteAppointmentAction(input: {
  id: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    await assertBarberOwnsAppointment(user, input.id);
    await deleteAppointment({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      userId: user.id,
    });
    return {};
  });
}

/** Finaliza el turno (Asistió): registra el corte y acredita un sello. */
export async function completeAppointmentAction(input: {
  id: string;
  serviceId?: string;
  price?: number;
  /** DNI opcional cuando el turno se cargó solo con nombre y apellido. */
  dni?: string;
  name?: string;
  lastName?: string;
  /** Finaliza el turno sin acreditar sello de fidelización. */
  skipStamp?: boolean;
}): Promise<ActionResult<{ rewardCreated: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    await assertBarberOwnsAppointment(user, input.id);

    let customerId: string | undefined;
    const dni = input.dni?.trim() ?? "";
    if (dni) {
      if (dni.length < 4) throw new AppError("DNI inválido.", 400);
      const appt = await prisma.appointment.findFirst({
        where: { id: input.id, tenantId: user.tenantId! },
        select: { customerId: true, guestName: true, guestLastName: true },
      });
      if (!appt) throw new AppError("Turno no encontrado.", 404);
      if (!appt.customerId) {
        const customer = await resolveOrCreateCustomerByDni({
          tenantId: user.tenantId!,
          name: input.name ?? appt.guestName,
          lastName: input.lastName ?? appt.guestLastName,
          dni,
        });
        customerId = customer.id;
      }
    }

    const result = await completeAppointment({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      userId: user.id,
      serviceId: input.serviceId,
      price: input.price,
      customerId,
      skipStamp: input.skipStamp,
    });
    return { rewardCreated: result.reward != null };
  });
}
