import { prisma } from "@/lib/prisma";
import { toDateKey, minutesToTime } from "@/lib/utils";
import { getTenantSettings } from "./settings";

export type Slot = { startsAt: Date; endsAt: Date };

const STEP_MIN = 15;

type SlotOptions = {
  /** Excluye un turno del chequeo de superposición (al editar ese mismo turno). */
  excludeAppointmentId?: string;
  /** Aplica anticipación mínima/máxima (pensado para reserva online). */
  applyAdvanceLimits?: boolean;
  /** Minutos extra a evaluar además de la grilla (p. ej. la hora actual al editar). */
  includeMinutes?: number;
  /** Cada cuántos minutos se generan inicios candidatos (por defecto 15). */
  stepMinutes?: number;
  /**
   * Si es true, los horarios se generan en cadena: cada uno dura
   * `serviceDurationMin` y el siguiente empieza donde termina el anterior. Si un
   * candidato choca con un turno existente, se salta al final de ese turno; con
   * descansos o bloqueos, al final del descanso o bloqueo. Pensado para el
   * cálculo "Calcular cada X min" de la agenda.
   */
  flowAfterAppointments?: boolean;
};

/** Barberos activos de una barbería; opcionalmente filtrados por servicio. */
export async function getActiveBarbers(tenantId: string, serviceId?: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { modality: true },
  });
  // En modalidad individual, el único barbero realiza todos los servicios.
  const filterByService = tenant?.modality === "MULTIPLE" && !!serviceId;

  return prisma.barber.findMany({
    where: {
      tenantId,
      active: true,
      ...(filterByService ? { services: { some: { serviceId } } } : {}),
    },
    include: { user: { select: { name: true, lastName: true, avatarUrl: true } } },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
  });
}

async function slotsForBarber(
  tenantId: string,
  barberId: string,
  serviceDurationMin: number,
  date: Date,
  settings: Awaited<ReturnType<typeof getTenantSettings>>,
  opts: SlotOptions = {},
): Promise<Slot[]> {
  const day = date.getDay();

  const specific = await prisma.workingHours.findFirst({
    where: { tenantId, barberId, dayOfWeek: day },
  });
  const general = await prisma.workingHours.findFirst({
    where: { tenantId, barberId: null, dayOfWeek: day },
  });
  const wh = specific ?? general;
  if (!wh) return [];

  const dateKey = toDateKey(date);

  const blocks = await prisma.scheduleBlock.findMany({
    where: {
      tenantId,
      date: dateKey,
      OR: [{ barberId }, { barberId: null }],
    },
  });

  // Día completo no laborable (feriado / vacaciones)
  if (blocks.some((b) => b.type !== "BLOCK")) return [];

  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  const appointments = await prisma.appointment.findMany({
    where: {
      tenantId,
      barberId,
      startsAt: { lt: endOfDay },
      endsAt: { gt: startOfDay },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      ...(opts.excludeAppointmentId
        ? { id: { not: opts.excludeAppointmentId } }
        : {}),
    },
  });

  const gap = settings.slotGapMin;
  const applyAdvance = opts.applyAdvanceLimits !== false;
  const now = new Date();
  const minAdvance = new Date(
    now.getTime() + settings.minAdvanceHours * 3600 * 1000,
  );
  const maxAdvance = new Date(now);
  maxAdvance.setDate(maxAdvance.getDate() + settings.maxAdvanceDays);

  // Grilla de inicios (cada `stepMinutes`, por defecto 15) + horario puntual a incluir
  const step = opts.stepMinutes ?? STEP_MIN;

  // Modo "flujo": los horarios se generan en cadena (cada uno dura la duración
  // estimada y el siguiente arranca donde termina el anterior). Si un candidato
  // choca con un turno existente, el siguiente arranca cuando ese turno termina
  // (p. ej. turno 9:00–9:40 con estimación de 60 min → próximo 9:40–10:40).
  if (opts.flowAfterAppointments) {
    const breakStart = wh.breakStartMinutes;
    const breakEnd = wh.breakEndMinutes;
    const blockIntervals = blocks
      .filter(
        (b) =>
          b.type === "BLOCK" && b.startMinutes != null && b.endMinutes != null,
      )
      .map((b) => ({ start: b.startMinutes!, end: b.endMinutes! }));
    const apptIntervals = appointments.map((a) => ({
      start: (a.startsAt.getTime() - startOfDay.getTime()) / 60000,
      end: (a.endsAt.getTime() - startOfDay.getTime()) / 60000,
    }));

    const flow: Slot[] = [];
    let m = wh.openMinutes;
    let guard = 0;
    while (m + serviceDurationMin <= wh.closeMinutes && guard++ < 2000) {
      let jump = -1;
      if (
        breakStart != null &&
        breakEnd != null &&
        m + serviceDurationMin > breakStart &&
        m < breakEnd
      ) {
        jump = Math.max(jump, breakEnd);
      }
      for (const b of blockIntervals) {
        if (m + serviceDurationMin > b.start && m < b.end) {
          jump = Math.max(jump, b.end);
        }
      }
      for (const a of apptIntervals) {
        if (a.start < m + serviceDurationMin + gap && a.end + gap > m) {
          jump = Math.max(jump, a.end + gap);
        }
      }
      if (jump > m) {
        m = jump;
        continue;
      }

      const s = new Date(date);
      s.setHours(0, 0, 0, 0);
      s.setMinutes(m);
      const e = new Date(date);
      e.setHours(0, 0, 0, 0);
      e.setMinutes(m + serviceDurationMin);

      if (!applyAdvance || (s >= minAdvance && s <= maxAdvance)) {
        flow.push({ startsAt: s, endsAt: e });
      }
      m += step;
    }
    return flow;
  }

  const candidates = new Set<number>();
  for (
    let m = wh.openMinutes;
    m + serviceDurationMin <= wh.closeMinutes;
    m += step
  ) {
    candidates.add(m);
  }
  if (opts.includeMinutes != null) candidates.add(opts.includeMinutes);

  const slots: Slot[] = [];

  for (const m of [...candidates].sort((a, b) => a - b)) {
    if (m < wh.openMinutes || m + serviceDurationMin > wh.closeMinutes) continue;

    const s = new Date(date);
    s.setHours(0, 0, 0, 0);
    s.setMinutes(m);
    const e = new Date(date);
    e.setHours(0, 0, 0, 0);
    e.setMinutes(m + serviceDurationMin);

    if (applyAdvance) {
      if (s < minAdvance) continue;
      if (s > maxAdvance) continue;
    }

    // Descanso
    if (wh.breakStartMinutes != null && wh.breakEndMinutes != null) {
      if (
        m + serviceDurationMin > wh.breakStartMinutes &&
        m < wh.breakEndMinutes
      )
        continue;
    }

    // Bloqueos puntuales
    const inBlock = blocks.some(
      (b) =>
        b.type === "BLOCK" &&
        b.startMinutes != null &&
        b.endMinutes != null &&
        m + serviceDurationMin > b.startMinutes &&
        m < b.endMinutes,
    );
    if (inBlock) continue;

    // Superposición con turnos existentes (considerando el gap)
    const conflict = appointments.some(
      (a) =>
        a.startsAt.getTime() < e.getTime() + gap * 60000 &&
        a.endsAt.getTime() + gap * 60000 > s.getTime(),
    );
    if (conflict) continue;

    slots.push({ startsAt: s, endsAt: e });
  }

  return slots;
}

/** Horarios disponibles para una fecha, para un barbero o en general. */
export async function getAvailableSlots(params: {
  tenantId: string;
  serviceDurationMin: number;
  date: Date;
  barberId?: string;
  serviceId?: string;
}): Promise<Slot[]> {
  const settings = await getTenantSettings(params.tenantId);

  let barberIds: string[];
  if (params.barberId) {
    barberIds = [params.barberId];
  } else {
    const barbers = await getActiveBarbers(params.tenantId, params.serviceId);
    barberIds = barbers.map((b) => b.id);
  }

  if (barberIds.length === 0) return [];

  const all = await Promise.all(
    barberIds.map((id) =>
      slotsForBarber(
        params.tenantId,
        id,
        params.serviceDurationMin,
        params.date,
        settings,
      ),
    ),
  );

  // Unión de horarios (deduplicado por hora de inicio)
  const map = new Map<string, Slot>();
  for (const list of all) {
    for (const slot of list) {
      map.set(minutesToTime(slot.startsAt.getHours() * 60 + slot.startsAt.getMinutes()), slot);
    }
  }
  return [...map.values()].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
  );
}

/**
 * Horarios disponibles para agendar manualmente desde el panel.
 * Usa los horarios laborales, descansos, bloqueos y turnos existentes del barbero,
 * con la duración elegida para el turno. No aplica límites de anticipación.
 */
export async function getAgendaSlots(params: {
  tenantId: string;
  barberId: string;
  date: Date;
  durationMin: number;
  excludeAppointmentId?: string;
  includeMinutes?: number;
}): Promise<Slot[]> {
  const settings = await getTenantSettings(params.tenantId);
  return slotsForBarber(
    params.tenantId,
    params.barberId,
    params.durationMin,
    params.date,
    settings,
    {
      excludeAppointmentId: params.excludeAppointmentId,
      applyAdvanceLimits: false,
      includeMinutes: params.includeMinutes,
    },
  );
}

export type FreeSlot = Slot & { barberId: string };

/**
 * Bloques libres de un día para el tablero de agenda.
 * - Si se indica `barberId`, calcula solo para ese barbero.
 * - Si no, une la disponibilidad de todos los barberos activos (cada bloque
 *   queda asociado al primer barbero que puede atenderlo).
 * - Cada horario dura `durationMin` y se generan en cadena cada `stepMinutes`
 *   (por defecto `stepMinutes` = `durationMin`).
 * - Si un horario choca con un turno existente, el siguiente empieza cuando
 *   termina ese turno (sin huecos extra).
 */
export async function getDayFreeSlots(params: {
  tenantId: string;
  date: Date;
  durationMin: number;
  barberId?: string;
  stepMinutes?: number;
}): Promise<FreeSlot[]> {
  const settings = await getTenantSettings(params.tenantId);
  const step = params.stepMinutes ?? params.durationMin;

  let barberIds: string[];
  if (params.barberId) {
    barberIds = [params.barberId];
  } else {
    barberIds = (await getActiveBarbers(params.tenantId)).map((b) => b.id);
  }
  if (barberIds.length === 0) return [];

  const all = await Promise.all(
    barberIds.map(async (id) => ({
      id,
      slots: await slotsForBarber(
        params.tenantId,
        id,
        params.durationMin,
        params.date,
        settings,
        {
          applyAdvanceLimits: false,
          stepMinutes: step,
          flowAfterAppointments: true,
        },
      ),
    })),
  );

  const map = new Map<number, FreeSlot>();
  for (const { id, slots } of all) {
    for (const slot of slots) {
      const key = slot.startsAt.getTime();
      if (!map.has(key)) map.set(key, { ...slot, barberId: id });
    }
  }
  return [...map.values()].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
  );
}

/**
 * Verifica que el barbero esté libre en ese horario: solo controla superposición
 * con turnos activos (respetando el tiempo entre turnos). No aplica horario
 * laboral, descanso ni bloqueos: el panel puede agendar fuera de atención.
 */
export async function isBarberFree(params: {
  tenantId: string;
  barberId: string;
  startsAt: Date;
  durationMin: number;
  excludeAppointmentId?: string;
}): Promise<boolean> {
  const settings = await getTenantSettings(params.tenantId);
  const endsAt = new Date(
    params.startsAt.getTime() + params.durationMin * 60000,
  );
  const gapMs = settings.slotGapMin * 60000;

  const overlap = await prisma.appointment.findFirst({
    where: {
      tenantId: params.tenantId,
      barberId: params.barberId,
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
      startsAt: { lt: new Date(endsAt.getTime() + gapMs) },
      endsAt: { gt: new Date(params.startsAt.getTime() - gapMs) },
      ...(params.excludeAppointmentId
        ? { id: { not: params.excludeAppointmentId } }
        : {}),
    },
    select: { id: true },
  });
  return !overlap;
}

/** Determina qué barbero atiende un horario (para reservas "cualquier barbero"). */
export async function findBarberForSlot(
  tenantId: string,
  serviceId: string,
  slot: Slot,
): Promise<string | null> {
  const settings = await getTenantSettings(tenantId);
  const barbers = await getActiveBarbers(tenantId, serviceId);
  for (const barber of barbers) {
    const slots = await slotsForBarber(
      tenantId,
      barber.id,
      (slot.endsAt.getTime() - slot.startsAt.getTime()) / 60000,
      slot.startsAt,
      settings,
    );
    if (
      slots.some(
        (s) => s.startsAt.getTime() === slot.startsAt.getTime(),
      )
    ) {
      return barber.id;
    }
  }
  return null;
}
