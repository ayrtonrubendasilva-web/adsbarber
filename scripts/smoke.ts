import { PrismaClient, Role, Modality } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createAppointment, rescheduleAppointment } from "../src/lib/services/booking";
import {
  completeAppointment,
  confirmServiceRequest,
  rejectServiceRequest,
  registerManualCut,
  redeemReward,
} from "../src/lib/services/cuts";
import {
  createStampRequest,
  getStampReceipt,
  WALK_IN_LABEL,
} from "../src/lib/services/stamp-requests";
import {
  getAvailableSlots,
  getActiveBarbers,
  findBarberForSlot,
  getAgendaSlots,
  getDayFreeSlots,
  isBarberFree,
} from "../src/lib/services/availability";
import { ensureTenantSettings } from "../src/lib/services/settings";
import {
  argentinaDateKey,
  buildAppointmentReminderMessage,
  buildDailySummaryMessage,
  getOrCreateVapidKeys,
  removePushSubscription,
  savePushSubscription,
} from "../src/lib/services/notifications";
import { argentinaDayRange } from "../src/lib/utils";
import { getMonthlyRevenue } from "../src/lib/services/revenue";

const prisma = new PrismaClient();

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    passed++;
    console.log(`  ✔ ${name}`);
  } else {
    failed++;
    console.log(`  ✘ ${name}`, extra ?? "");
  }
}

async function main() {
  const slug = `smoke-${Date.now()}`;
  console.log(`\n→ Creando barbería de prueba "${slug}"\n`);

  // 1. Tenant + settings + admin + primary barber
  const tenant = await prisma.tenant.create({
    data: { name: "Smoke Test", slug, modality: Modality.INDIVIDUAL },
  });
  const admin = await prisma.user.create({
    data: {
      email: `${slug}@test.com`,
      passwordHash: await bcrypt.hash("password123", 10),
      name: "Admin",
      lastName: "Test",
      role: Role.ADMIN,
      tenantId: tenant.id,
    },
  });
  await prisma.tenant.update({ where: { id: tenant.id }, data: { adminUserId: admin.id } });
  const settings = await ensureTenantSettings(tenant.id);
  const barber = await prisma.barber.create({
    data: { tenantId: tenant.id, userId: admin.id, isPrimary: true },
  });

  // 2. Servicios
  const corte = await prisma.service.create({
    data: { tenantId: tenant.id, name: "Corte Clásico", price: 5000, durationMin: 30 },
  });

  // 3. Cliente
  const customer = await prisma.customer.create({
    data: { tenantId: tenant.id, name: "Juan", lastName: "Pérez", dni: "30111222" },
  });
  await prisma.loyaltyCard.create({ data: { tenantId: tenant.id, customerId: customer.id } });

  // 4. Horario laboral (mañana, 8:00 - 20:00, para que siempre haya turnos)
  const testDate = new Date();
  testDate.setDate(testDate.getDate() + 1);
  testDate.setHours(12, 0, 0, 0);
  await prisma.workingHours.create({
    data: {
      tenantId: tenant.id,
      dayOfWeek: testDate.getDay(),
      openMinutes: 8 * 60,
      closeMinutes: 20 * 60,
    },
  });

  // 5. Disponibilidad
  const slots = await getAvailableSlots({
    tenantId: tenant.id,
    serviceDurationMin: 30,
    date: testDate,
  });
  check("getAvailableSlots devuelve horarios", slots.length > 0, slots.length);
  const firstSlot = slots[0];

  // 5b. Modalidad individual: el barbero principal resuelve por servicio (sin BarberService)
  const activeByService = await getActiveBarbers(tenant.id, corte.id);
  check("individual: barbero activo sin asignaciones igual atiende el servicio", activeByService.length === 1, activeByService.length);
  const anyBarber = await findBarberForSlot(tenant.id, corte.id, firstSlot);
  check("individual: autoasignación de barbero", anyBarber === barber.id, anyBarber);

  const slotAt = <T extends { startsAt: Date }>(list: T[], minutes: number) =>
    list.find(
      (s) =>
        s.startsAt.getHours() * 60 + s.startsAt.getMinutes() === minutes,
    );

  // 5c. Horarios del panel según duración elegida y horario laboral
  const agendaSlots30 = await getAgendaSlots({
    tenantId: tenant.id,
    barberId: barber.id,
    date: testDate,
    durationMin: 30,
  });
  const agendaSlots60 = await getAgendaSlots({
    tenantId: tenant.id,
    barberId: barber.id,
    date: testDate,
    durationMin: 60,
  });
  check(
    "getAgendaSlots: 30 min ofrece 19:30 (hasta 20:00)",
    !!slotAt(agendaSlots30, 19 * 60 + 30),
  );
  check(
    "getAgendaSlots: 60 min no ofrece 19:30 y sí 19:00",
    !slotAt(agendaSlots60, 19 * 60 + 30) && !!slotAt(agendaSlots60, 19 * 60),
  );
  check(
    "getAgendaSlots: respeta horario laboral (sin turnos antes de las 8)",
    !slotAt(agendaSlots30, 7 * 60 + 45),
  );

  // 5d. Tablero del día: bloques consecutivos cada `durationMin`
  const daySlots = await getDayFreeSlots({
    tenantId: tenant.id,
    date: testDate,
    durationMin: 30,
  });
  check(
    "tablero día: bloques de 30 min cada 30 min",
    daySlots.length > 0 &&
      daySlots.every(
        (s) => s.endsAt.getTime() - s.startsAt.getTime() === 30 * 60000,
      ) &&
      daySlots[1].startsAt.getTime() - daySlots[0].startsAt.getTime() ===
        30 * 60000,
  );
  check(
    "tablero día: cada bloque libre trae barbero",
    daySlots.every((s) => !!s.barberId && s.barberId === barber.id),
  );

  // 6. Crear turno
  const appt = await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: firstSlot.startsAt,
    source: "MANUAL",
    userId: admin.id,
  });
  check("createAppointment crea el turno", !!appt.id);

  // 7. Doble reserva debe fallar
  let doubleBooked = false;
  try {
    await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: firstSlot.startsAt,
      source: "MANUAL",
      userId: admin.id,
    });
  } catch {
    doubleBooked = true;
  }
  check("previene doble reserva (superposición)", doubleBooked);

  // 7b. Duración personalizada por turno y superposición al extenderla
  const slot900 = slotAt(agendaSlots30, 9 * 60)!;
  const longAppt = await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: slot900.startsAt,
    durationMin: 60,
    source: "MANUAL",
    userId: admin.id,
  });
  check(
    "turno con duración personalizada (60 min)",
    longAppt.durationMin === 60 &&
      longAppt.endsAt.getTime() - longAppt.startsAt.getTime() === 60 * 60000,
  );

  const daySlotsAfter = await getDayFreeSlots({
    tenantId: tenant.id,
    date: testDate,
    durationMin: 30,
  });
  check(
    "tablero día: oculta ocupados (8:00, 9:00, 9:30) y retoma al terminar (8:30 y 10:00)",
    !slotAt(daySlotsAfter, 8 * 60) &&
      !!slotAt(daySlotsAfter, 8 * 60 + 30) &&
      !slotAt(daySlotsAfter, 9 * 60) &&
      !slotAt(daySlotsAfter, 9 * 60 + 30) &&
      !!slotAt(daySlotsAfter, 10 * 60),
  );

  let overlapRejected = false;
  try {
    await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: new Date(slot900.startsAt.getTime() + 45 * 60000),
      source: "MANUAL",
      userId: admin.id,
    });
  } catch {
    overlapRejected = true;
  }
  check("rechaza turno que se superpone con uno de mayor duración", overlapRejected);

  const slot845 = slotAt(agendaSlots30, 8 * 60 + 45)!;
  const shortAppt = await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: slot845.startsAt,
    durationMin: 15,
    source: "MANUAL",
    userId: admin.id,
  });
  let extendRejected = false;
  try {
    await rescheduleAppointment({
      tenantId: tenant.id,
      appointmentId: shortAppt.id,
      durationMin: 30,
      userId: admin.id,
    });
  } catch {
    extendRejected = true;
  }
  check("rechaza extender duración si se superpone con otro turno", extendRejected);

  // 7c. Panel (admin/barbero) puede agendar fuera del horario de atención;
  //     la reserva de clientes (PUBLIC) debe respetarlo.
  const afterClose = new Date(testDate);
  afterClose.setHours(20, 30, 0, 0);
  const offHours = await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: afterClose,
    durationMin: 60,
    source: "MANUAL",
    userId: admin.id,
  });
  check(
    "panel: permite agendar fuera del horario de atención (20:30)",
    offHours.startsAt.getTime() === afterClose.getTime() &&
      offHours.endsAt.getTime() === afterClose.getTime() + 60 * 60000,
  );

  const at1830 = new Date(testDate);
  at1830.setHours(18, 30, 0, 0);
  const freeAt1830 = await isBarberFree({
    tenantId: tenant.id,
    barberId: barber.id,
    startsAt: at1830,
    durationMin: 30,
  });
  const busyAtOffHours = await isBarberFree({
    tenantId: tenant.id,
    barberId: barber.id,
    startsAt: afterClose,
    durationMin: 30,
  });
  check(
    "isBarberFree: libre en horario libre y ocupado si se superpone",
    freeAt1830 && !busyAtOffHours,
  );

  let publicOffHoursRejected = false;
  try {
    await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: afterClose,
      durationMin: 30,
      source: "PUBLIC",
      autoConfirm: true,
    });
  } catch {
    publicOffHoursRejected = true;
  }
  check(
    "cliente (PUBLIC): rechaza turno fuera del horario de atención",
    publicOffHoursRejected,
  );

  const at1700 = new Date(testDate);
  at1700.setHours(17, 0, 0, 0);
  const publicInHours = await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: at1700,
    durationMin: 30,
    source: "PUBLIC",
    autoConfirm: true,
  });
  check(
    "cliente (PUBLIC): permite turno dentro del horario de atención",
    !!publicInHours.id,
  );

  // 7d. Fechas pasadas: no se pueden agendar ni reubicar turnos ahí.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(12, 0, 0, 0);
  let pastRejected = false;
  try {
    await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: yesterday,
      durationMin: 30,
      source: "MANUAL",
      userId: admin.id,
    });
  } catch {
    pastRejected = true;
  }
  check("panel: rechaza agendar en una fecha pasada", pastRejected);

  const pastAppt = await prisma.appointment.create({
    data: {
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: yesterday,
      endsAt: new Date(yesterday.getTime() + 30 * 60000),
      price: 5000,
      durationMin: 30,
      status: "PENDING",
      source: "MANUAL",
    },
  });
  let moveToPastRejected = false;
  try {
    await rescheduleAppointment({
      tenantId: tenant.id,
      appointmentId: pastAppt.id,
      startsAt: new Date(yesterday.getTime() + 30 * 60000),
      userId: admin.id,
    });
  } catch {
    moveToPastRejected = true;
  }
  check("panel: rechaza mover un turno a una fecha pasada", moveToPastRejected);

  const keptPast = await rescheduleAppointment({
    tenantId: tenant.id,
    appointmentId: pastAppt.id,
    durationMin: 45,
    userId: admin.id,
  });
  check(
    "panel: permite editar un turno pasado sin cambiarle el horario",
    keptPast.durationMin === 45 &&
      keptPast.endsAt.getTime() === yesterday.getTime() + 45 * 60000,
  );

  // 7e. "Calcular cada X min" = duración estimada de cada horario, en cadena:
  //     turno de 40 min a las 9:00 (termina 9:40) con estimación de 60 min →
  //     el próximo horario es 9:40–10:40 (no 10:00 ni 10:40).
  const flowDate = new Date(testDate);
  flowDate.setDate(flowDate.getDate() + 1);
  flowDate.setHours(12, 0, 0, 0);
  await prisma.workingHours.create({
    data: {
      tenantId: tenant.id,
      dayOfWeek: flowDate.getDay(),
      openMinutes: 9 * 60,
      closeMinutes: 18 * 60,
    },
  });
  const flow900 = new Date(flowDate);
  flow900.setHours(9, 0, 0, 0);
  await createAppointment({
    tenantId: tenant.id,
    customerId: customer.id,
    serviceId: corte.id,
    barberId: barber.id,
    startsAt: flow900,
    durationMin: 40,
    source: "MANUAL",
    userId: admin.id,
  });
  const flowSlots = await getDayFreeSlots({
    tenantId: tenant.id,
    date: flowDate,
    durationMin: 60,
  });
  const flow940 = slotAt(flowSlots, 9 * 60 + 40);
  check(
    "calcular cada 60: turno 9:00–9:40 → próximo horario 9:40–10:40 (60 min)",
    flowSlots.length > 0 &&
      flowSlots.every(
        (s) => s.endsAt.getTime() - s.startsAt.getTime() === 60 * 60000,
      ) &&
      flow940?.endsAt.getHours() === 10 &&
      flow940?.endsAt.getMinutes() === 40 &&
      !!slotAt(flowSlots, 10 * 60 + 40) &&
      !slotAt(flowSlots, 9 * 60) &&
      !slotAt(flowSlots, 10 * 60) &&
      !slotAt(flowSlots, 11 * 60),
    flowSlots.map(
      (s) =>
        `${s.startsAt.getHours()}:${String(s.startsAt.getMinutes()).padStart(2, "0")}`,
    ),
  );

  // 8. Finalizar turno → 1 sello
  const r1 = await completeAppointment({
    tenantId: tenant.id,
    appointmentId: appt.id,
    userId: admin.id,
  });
  let card = await prisma.loyaltyCard.findUnique({ where: { customerId: customer.id } });
  check("finalizar turno suma 1 sello", card?.stampsCurrent === 1, card?.stampsCurrent);

  // 9. Registrar 4 cortes manuales → llegar a 5 sellos → premio
  let rewardCreated = false;
  for (let i = 0; i < 4; i++) {
    const r = await registerManualCut({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      price: 5000,
      userId: admin.id,
    });
    if (r.reward) rewardCreated = true;
  }
  card = await prisma.loyaltyCard.findUnique({ where: { customerId: customer.id } });
  check("5 cortes generan 1 premio", rewardCreated, card);
  check("ronda reiniciada a 0 sellos", card?.stampsCurrent === 0, card?.stampsCurrent);
  check("premios disponibles = 1", card?.rewardsAvailable === 1, card?.rewardsAvailable);

  // 10. Canjear premio
  const reward = await prisma.reward.findFirst({
    where: { tenantId: tenant.id, status: "AVAILABLE" },
  });
  check("existe premio disponible", !!reward);
  if (reward) {
    await redeemReward({
      tenantId: tenant.id,
      rewardId: reward.id,
      userId: admin.id,
      serviceId: corte.id,
      barberId: barber.id,
    });
    const redeemed = await prisma.reward.findUnique({ where: { id: reward.id } });
    const freeVisit = await prisma.visit.findFirst({ where: { rewardId: reward.id } });
    check("premio marcado como canjeado", redeemed?.status === "REDEEMED");
    check("se registró corte gratis", !!freeVisit && freeVisit.isFree);
  }

  // 11. Independencia de tenants: el DNI 30111222 no existe en otro tenant
  const other = await prisma.customer.findFirst({
    where: { tenantId: "tenant-inexistente", dni: "30111222" },
  });
  check("DNI aislado por tenant", other === null);

  // 12. Reasignación de turno
  if (slots.length >= 2) {
    const newSlot = slots[slots.length - 1]; // último slot libre (lejos del primero)
    const appt2 = await createAppointment({
      tenantId: tenant.id,
      customerId: customer.id,
      serviceId: corte.id,
      barberId: barber.id,
      startsAt: newSlot.startsAt,
      source: "MANUAL",
      userId: admin.id,
    });
    const target = new Date(newSlot.startsAt.getTime() - 30 * 60000);
    await rescheduleAppointment({
      tenantId: tenant.id,
      appointmentId: appt2.id,
      startsAt: target,
      userId: admin.id,
    });
    const moved = await prisma.appointment.findUnique({ where: { id: appt2.id } });
    check("reasignar turno cambia la hora", moved?.startsAt.getTime() === target.getTime());
  } else {
    check("reasignar turno cambia la hora (sin suficientes slots)", true);
  }

  // 13. Flujo QR de fidelización (8 escenarios)
  console.log("\n→ Pruebas de solicitudes de sello por QR\n");

  let dniSeq = 41000000;
  async function makeQrCustomer(label: string) {
    const dni = String(++dniSeq);
    return prisma.customer.create({
      data: { tenantId: tenant.id, name: label, lastName: "QR", dni },
    });
  }
  async function makeQrService(label: string, price = 4000) {
    return prisma.service.create({
      data: { tenantId: tenant.id, name: label, price, durationMin: 30 },
    });
  }
  async function makePendingQrAppt(
    customerId: string,
    serviceId: string,
    price = 4000,
    minutesFromNow = 120,
  ) {
    const startsAt = new Date(Date.now() + minutesFromNow * 60000);
    return prisma.appointment.create({
      data: {
        tenantId: tenant.id,
        customerId,
        serviceId,
        barberId: barber.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60000),
        price,
        durationMin: 30,
        status: "PENDING",
        source: "MANUAL",
      },
    });
  }
  async function cardOf(customerId: string) {
    return prisma.loyaltyCard.findUnique({ where: { customerId } });
  }
  async function expectFail(fn: () => Promise<unknown>): Promise<boolean> {
    try {
      await fn();
      return false;
    } catch {
      return true;
    }
  }

  // (1) Titular de turno solicita sello → comprobante del servidor, solicitud PENDING,
  //     sello recién al confirmar el barbero; no se puede pedir dos veces por el turno.
  {
    const c = await makeQrCustomer("Titular");
    const s = await makeQrService("QR Turno");
    const appt = await makePendingQrAppt(c.id, s.id, 4200);
    const receipt = await getStampReceipt({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    check(
      "QR (1) comprobante usa datos del turno en servidor",
      receipt.serviceName === s.name &&
        receipt.price === 4200 &&
        receipt.appointmentId === appt.id &&
        receipt.dni === c.dni,
      receipt,
    );
    const created = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    const reqRow = await prisma.serviceRequest.findUnique({
      where: { id: created.requestId },
    });
    const beforeCard = await cardOf(c.id);
    const beforeAppt = await prisma.appointment.findUnique({ where: { id: appt.id } });
    check(
      "QR (1) solicitud queda PENDING sin acreditar sello todavía",
      reqRow?.status === "PENDING" &&
        (beforeCard?.totalStamps ?? 0) === 0 &&
        beforeAppt?.status === "PENDING",
      { reqRow, beforeCard },
    );
    const confirmed = await confirmServiceRequest({
      tenantId: tenant.id,
      requestId: created.requestId,
      userId: admin.id,
    });
    const afterCard = await cardOf(c.id);
    const afterReq = await prisma.serviceRequest.findUnique({
      where: { id: created.requestId },
    });
    const afterAppt = await prisma.appointment.findUnique({ where: { id: appt.id } });
    const visit = await prisma.visit.findUnique({ where: { id: confirmed.visit.id } });
    check(
      "QR (1) confirmar acredita exactamente 1 sello y completa el turno",
      afterCard?.totalStamps === 1 &&
        afterCard?.stampsCurrent === 1 &&
        afterAppt?.status === "COMPLETED" &&
        afterReq?.status === "CONFIRMED" &&
        afterReq?.visitId === confirmed.visit.id &&
        visit?.appointmentId === appt.id,
      { afterCard, afterAppt, afterReq },
    );
    const dupRequest = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    );
    const dupConfirm = await expectFail(() =>
      confirmServiceRequest({
        tenantId: tenant.id,
        requestId: created.requestId,
        userId: admin.id,
      }),
    );
    check(
      "QR (1) no se puede volver a solicitar ni confirmar el mismo turno",
      dupRequest && dupConfirm,
    );
  }

  // (2) Llegada por orden de llegada (sin turno)
  {
    const c = await makeQrCustomer("Espontaneo");
    const s = await makeQrService("QR Walkin", 3500);
    const receipt = await getStampReceipt({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WALK_IN",
      serviceId: s.id,
      barberId: barber.id,
    });
    check(
      "QR (2) walk-in etiqueta atención sin turno previo",
      receipt.type === "WALK_IN" &&
        receipt.attentionLabel === WALK_IN_LABEL &&
        receipt.appointmentId === null &&
        receipt.price === 3500 &&
        receipt.barberId === barber.id,
      receipt,
    );
    const created = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WALK_IN",
      serviceId: s.id,
      barberId: barber.id,
    });
    const confirmed = await confirmServiceRequest({
      tenantId: tenant.id,
      requestId: created.requestId,
      userId: admin.id,
    });
    const card = await cardOf(c.id);
    const visit = await prisma.visit.findUnique({ where: { id: confirmed.visit.id } });
    check(
      "QR (2) confirmar walk-in registra visita sin turno y 1 sello",
      card?.totalStamps === 1 &&
        visit?.appointmentId === null &&
        visit?.serviceId === s.id &&
        visit?.barberId === barber.id,
      { card, visit },
    );
  }

  // (3) Turno ya acreditado (finalizado desde panel) no se puede seleccionar/solicitar
  {
    const c = await makeQrCustomer("Acreditado");
    const s = await makeQrService("QR Acreditado");
    const appt = await makePendingQrAppt(c.id, s.id);
    await completeAppointment({
      tenantId: tenant.id,
      appointmentId: appt.id,
      userId: admin.id,
    });
    const blockedReceipt = await expectFail(() =>
      getStampReceipt({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    );
    const blockedRequest = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    );
    const card = await cardOf(c.id);
    check(
      "QR (3) turno ya acreditado bloquea comprobante y solicitud (sin doble sello)",
      blockedReceipt && blockedRequest && card?.totalStamps === 1,
      card,
    );
  }

  // (4) Solicitud duplicada del mismo servicio walk-in mientras está pendiente
  {
    const c = await makeQrCustomer("Duplicado");
    const s = await makeQrService("QR Duplicado");
    const first = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WALK_IN",
      serviceId: s.id,
      barberId: barber.id,
    });
    const secondBlocked = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WALK_IN",
        serviceId: s.id,
        barberId: barber.id,
      }),
    );
    const count = await prisma.serviceRequest.count({
      where: { tenantId: tenant.id, customerId: c.id },
    });
    check(
      "QR (4) no permite dos solicitudes pendientes del mismo servicio",
      secondBlocked && count === 1,
      { count, first: first.requestId },
    );
  }

  // (5) Corte manual registrado desde el panel y luego escaneo QR → no acredita doble
  {
    const c = await makeQrCustomer("ManualQR");
    const s = await makeQrService("QR Manual");
    await registerManualCut({
      tenantId: tenant.id,
      customerId: c.id,
      serviceId: s.id,
      barberId: barber.id,
      price: 4000,
      userId: admin.id,
    });
    const appt = await makePendingQrAppt(c.id, s.id);
    const walkinBlocked = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WALK_IN",
        serviceId: s.id,
        barberId: barber.id,
      }),
    );
    const apptBlocked = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    );
    const card = await cardOf(c.id);
    check(
      "QR (5) corte manual previo bloquea solicitud QR del mismo servicio",
      walkinBlocked && apptBlocked && card?.totalStamps === 1,
      card,
    );
  }

  // (6) El barbero rechaza la solicitud → sin sello, sin visita, no confirmable
  {
    const c = await makeQrCustomer("Rechazado");
    const s = await makeQrService("QR Rechazo");
    const appt = await makePendingQrAppt(c.id, s.id);
    const created = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    const rejected = await rejectServiceRequest({
      tenantId: tenant.id,
      requestId: created.requestId,
      userId: admin.id,
      reason: "El servicio no coincide",
    });
    const reqRow = await prisma.serviceRequest.findUnique({
      where: { id: created.requestId },
    });
    const visits = await prisma.visit.count({
      where: { tenantId: tenant.id, customerId: c.id },
    });
    const card = await cardOf(c.id);
    const apptRow = await prisma.appointment.findUnique({ where: { id: appt.id } });
    const confirmBlocked = await expectFail(() =>
      confirmServiceRequest({
        tenantId: tenant.id,
        requestId: created.requestId,
        userId: admin.id,
      }),
    );
    const reRequestBlocked = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    );
    check(
      "QR (6) rechazo deja solicitud REJECTED con motivo, sin sello ni visita",
      rejected.rejectionReason === "El servicio no coincide" &&
        reqRow?.status === "REJECTED" &&
        reqRow?.rejectionReason === "El servicio no coincide" &&
        visits === 0 &&
        (card?.totalStamps ?? 0) === 0 &&
        apptRow?.status === "PENDING" &&
        confirmBlocked &&
        reRequestBlocked,
      { reqRow, visits, card },
    );
  }

  // (7) El cliente confirma el comprobante antes de que el barbero valide → no acredita solo
  {
    const c = await makeQrCustomer("Pendiente");
    const s = await makeQrService("QR Pendiente");
    const created = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WALK_IN",
      serviceId: s.id,
      barberId: barber.id,
    });
    const reqRow = await prisma.serviceRequest.findUnique({
      where: { id: created.requestId },
    });
    const card = await cardOf(c.id);
    const visits = await prisma.visit.count({
      where: { tenantId: tenant.id, customerId: c.id },
    });
    const stamps = await prisma.loyaltyStamp.count({
      where: { tenantId: tenant.id, customerId: c.id },
    });
    check(
      "QR (7) confirmar comprobante crea PENDING sin visita ni sello",
      reqRow?.status === "PENDING" &&
        reqRow?.visitId === null &&
        visits === 0 &&
        stamps === 0 &&
        (card?.totalStamps ?? 0) === 0,
      { reqRow, card },
    );
  }

  // (8) Dos solicitudes concurrentes para el mismo turno → solo una gana
  {
    const c = await makeQrCustomer("Concurrente");
    const s = await makeQrService("QR Carrera");
    const appt = await makePendingQrAppt(c.id, s.id);
    const results = await Promise.allSettled([
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    ]);
    const okCount = results.filter((r) => r.status === "fulfilled").length;
    const reqCount = await prisma.serviceRequest.count({
      where: { tenantId: tenant.id, appointmentId: appt.id },
    });
    check(
      "QR (8) dos solicitudes concurrentes al mismo turno: solo 1 se crea",
      okCount === 1 && reqCount === 1,
      { okCount, reqCount },
    );

    const winner = results.find((r) => r.status === "fulfilled");
    const winnerId =
      winner && winner.status === "fulfilled" ? winner.value.requestId : null;
    if (winnerId) {
      const confirmResults = await Promise.allSettled([
        confirmServiceRequest({
          tenantId: tenant.id,
          requestId: winnerId,
          userId: admin.id,
        }),
        confirmServiceRequest({
          tenantId: tenant.id,
          requestId: winnerId,
          userId: admin.id,
        }),
      ]);
      const confirmOk = confirmResults.filter(
        (r) => r.status === "fulfilled",
      ).length;
      const stamps = await prisma.loyaltyStamp.count({
        where: { tenantId: tenant.id, customerId: c.id },
      });
      const visits = await prisma.visit.count({
        where: { tenantId: tenant.id, customerId: c.id },
      });
      const card = await cardOf(c.id);
      check(
        "QR (8) dos confirmaciones concurrentes: solo 1 acredita sello y visita",
        confirmOk === 1 && stamps === 1 && visits === 1 && card?.totalStamps === 1,
        { confirmOk, stamps, visits, card },
      );
    } else {
      check("QR (8) dos confirmaciones concurrentes: solo 1 acredita sello", false);
    }
  }

  // (9) Turno cargado sin DNI (hoy) reclamado por el cliente → se vincula al confirmar
  const todayRange = argentinaDayRange();
  const todayNoon = new Date(todayRange.start.getTime() + 12 * 3600000);
  async function makeGuestQrAppt(
    serviceId: string,
    price = 4000,
    startsAt: Date = todayNoon,
    name = "Invitado",
    lastName = "Sin DNI",
  ) {
    return prisma.appointment.create({
      data: {
        tenantId: tenant.id,
        customerId: null,
        guestName: name,
        guestLastName: lastName,
        serviceId,
        barberId: barber.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60000),
        price,
        durationMin: 30,
        status: "PENDING",
        source: "MANUAL",
      },
    });
  }
  async function makeQrServiceFor(slugTenant: string, label: string, price = 4000) {
    return prisma.service.create({
      data: { tenantId: slugTenant, name: label, price, durationMin: 30 },
    });
  }
  {
    const c = await makeQrCustomer("Invitado");
    const s = await makeQrService("QR Invitado", 4300);
    const appt = await makeGuestQrAppt(s.id, 4300, todayNoon, "Invitado", "Sin DNI");
    const receipt = await getStampReceipt({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    check(
      "QR (9) turno sin DNI de hoy muestra a nombre de quién se cargó",
      receipt.guestName === "Invitado Sin DNI" &&
        receipt.price === 4300 &&
        receipt.appointmentId === appt.id,
      receipt,
    );
    const created = await createStampRequest({
      tenantId: tenant.id,
      customerId: c.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    const before = await prisma.appointment.findUnique({ where: { id: appt.id } });
    check(
      "QR (9) reclamar turno sin DNI no lo vincula hasta que el barbero confirma",
      before?.customerId === null && before?.status === "PENDING",
      before,
    );
    const confirmed = await confirmServiceRequest({
      tenantId: tenant.id,
      requestId: created.requestId,
      userId: admin.id,
    });
    const after = await prisma.appointment.findUnique({ where: { id: appt.id } });
    const card = await cardOf(c.id);
    const visit = await prisma.visit.findUnique({ where: { id: confirmed.visit.id } });
    check(
      "QR (9) confirmar vincula el turno al cliente, limpia el nombre invitado y acredita 1 sello",
      after?.customerId === c.id &&
        after?.guestName === null &&
        after?.guestLastName === null &&
        after?.status === "COMPLETED" &&
        card?.totalStamps === 1 &&
        visit?.appointmentId === appt.id &&
        confirmed.isGuestAppointment === true &&
        confirmed.linkedGuestName === "Invitado Sin DNI",
      { after, card, confirmed },
    );
  }

  // (10) Turnos sin DNI de ayer o de mañana no se pueden reclamar
  {
    const c = await makeQrCustomer("FueraDeDia");
    const s = await makeQrService("QR OtroDia");
    const yesterday = new Date(todayRange.start.getTime() - 60 * 60000);
    const tomorrow = new Date(todayRange.start.getTime() + 25 * 3600000);
    const apptYesterday = await makeGuestQrAppt(s.id, 4000, yesterday);
    const apptTomorrow = await makeGuestQrAppt(s.id, 4000, tomorrow);
    const failYesterday = await expectFail(() =>
      getStampReceipt({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: apptYesterday.id,
      }),
    );
    const failTomorrow = await expectFail(() =>
      createStampRequest({
        tenantId: tenant.id,
        customerId: c.id,
        type: "WITH_APPOINTMENT",
        appointmentId: apptTomorrow.id,
      }),
    );
    check(
      "QR (10) turno sin DNI de ayer o de mañana bloquea comprobante y solicitud",
      failYesterday && failTomorrow,
    );
  }

  // (11) Rechazo de turno invitado libera el turno para que el cliente correcto lo reclame
  {
    const wrong = await makeQrCustomer("Equivocado");
    const right = await makeQrCustomer("Correcto");
    const s = await makeQrService("QR Liberado");
    const appt = await makeGuestQrAppt(s.id, 4000, todayNoon, "Correcto", "QR");
    const first = await createStampRequest({
      tenantId: tenant.id,
      customerId: wrong.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    await rejectServiceRequest({
      tenantId: tenant.id,
      requestId: first.requestId,
      userId: admin.id,
      reason: "El turno no es de este cliente",
    });
    const reqRow = await prisma.serviceRequest.findUnique({
      where: { id: first.requestId },
    });
    const apptAfterReject = await prisma.appointment.findUnique({
      where: { id: appt.id },
    });
    check(
      "QR (11) rechazar solicitud de turno invitado la desvincula y libera el turno",
      reqRow?.status === "REJECTED" &&
        reqRow?.appointmentId === null &&
        apptAfterReject?.status === "PENDING" &&
        apptAfterReject?.customerId === null &&
        apptAfterReject?.guestName === "Correcto",
      { reqRow, apptAfterReject },
    );
    const second = await createStampRequest({
      tenantId: tenant.id,
      customerId: right.id,
      type: "WITH_APPOINTMENT",
      appointmentId: appt.id,
    });
    const confirmed = await confirmServiceRequest({
      tenantId: tenant.id,
      requestId: second.requestId,
      userId: admin.id,
    });
    const apptFinal = await prisma.appointment.findUnique({ where: { id: appt.id } });
    const wrongCard = await cardOf(wrong.id);
    const rightCard = await cardOf(right.id);
    check(
      "QR (11) el cliente correcto reclama y confirma el turno liberado",
      apptFinal?.customerId === right.id &&
        apptFinal?.status === "COMPLETED" &&
        confirmed.visit.customerId === right.id &&
        rightCard?.totalStamps === 1 &&
        (wrongCard?.totalStamps ?? 0) === 0,
      { apptFinal, wrongCard, rightCard },
    );
  }

  // (12) Dos clientes reclaman el mismo turno invitado a la vez → solo uno gana
  {
    const c1 = await makeQrCustomer("CarreraUno");
    const c2 = await makeQrCustomer("CarreraDos");
    const s = await makeQrService("QR CarreraInvitado");
    const appt = await makeGuestQrAppt(s.id, 4000, todayNoon, "Titular", "Invitado");
    const results = await Promise.allSettled([
      createStampRequest({
        tenantId: tenant.id,
        customerId: c1.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
      createStampRequest({
        tenantId: tenant.id,
        customerId: c2.id,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
      }),
    ]);
    const okCount = results.filter((r) => r.status === "fulfilled").length;
    const reqCount = await prisma.serviceRequest.count({
      where: { tenantId: tenant.id, appointmentId: appt.id },
    });
    check(
      "QR (12) dos clientes reclaman el mismo turno invitado: solo 1 solicitud gana",
      okCount === 1 && reqCount === 1,
      { okCount, reqCount },
    );
  }

  // (13) Aislamiento por tenant: un turno invitado de otra barbería no se puede reclamar
  {
    const otherSlug = `smoke-other-${Date.now()}`;
    const otherTenant = await prisma.tenant.create({
      data: { name: "Otra Barbería", slug: otherSlug, modality: Modality.INDIVIDUAL },
    });
    try {
      const otherService = await makeQrServiceFor(otherTenant.id, "Servicio Otra");
      const otherAppt = await prisma.appointment.create({
        data: {
          tenantId: otherTenant.id,
          customerId: null,
          guestName: "Ajeno",
          guestLastName: "OtroTenant",
          serviceId: otherService.id,
          barberId: barber.id,
          startsAt: todayNoon,
          endsAt: new Date(todayNoon.getTime() + 30 * 60000),
          price: 4000,
          durationMin: 30,
          status: "PENDING",
          source: "MANUAL",
        },
      });
      const c = await makeQrCustomer("MismoTenant");
      const blocked = await expectFail(() =>
        getStampReceipt({
          tenantId: tenant.id,
          customerId: c.id,
          type: "WITH_APPOINTMENT",
          appointmentId: otherAppt.id,
        }),
      );
      check(
        "QR (13) turno invitado de otra barbería no se puede reclamar",
        blocked,
      );
    } finally {
      await prisma.tenant.delete({ where: { id: otherTenant.id } });
    }
  }

  // (14) Finalizar sin acreditar sello (barberías que no usan fidelización)
  {
    const c = await makeQrCustomer("SinSello");
    const s = await makeQrService("Corte Sin Sello", 4500);
    const appt = await makePendingQrAppt(c.id, s.id, 4500);
    const res = await completeAppointment({
      tenantId: tenant.id,
      appointmentId: appt.id,
      userId: admin.id,
      skipStamp: true,
    });
    const apptAfter = await prisma.appointment.findUnique({ where: { id: appt.id } });
    const visit = await prisma.visit.findUnique({ where: { appointmentId: appt.id } });
    const card = await cardOf(c.id);
    check(
      "finalizar sin sello: completa turno y registra corte sin acreditar sello",
      apptAfter?.status === "COMPLETED" &&
        !!visit &&
        res.reward === null &&
        (card?.totalStamps ?? 0) === 0,
      { apptAfter, visit, card },
    );

    const guest = await makeGuestQrAppt(s.id, 4500, todayNoon, "Sin", "Ficha");
    const guestRes = await completeAppointment({
      tenantId: tenant.id,
      appointmentId: guest.id,
      userId: admin.id,
      skipStamp: true,
    });
    const guestAfter = await prisma.appointment.findUnique({ where: { id: guest.id } });
    const guestVisit = await prisma.visit.findUnique({ where: { appointmentId: guest.id } });
    check(
      "finalizar sin sello: turno sin DNI completa y registra el ingreso sin ficha de cliente",
      guestAfter?.status === "COMPLETED" &&
        guestAfter?.customerId === null &&
        guestAfter?.guestName === "Sin" &&
        guestVisit !== null &&
        guestVisit.customerId === null &&
        Number(guestVisit.price) === 4500 &&
        guestVisit.isFree === false &&
        guestRes.visit?.id === guestVisit.id,
      { guestAfter, guestVisit, guestRes },
    );

    const monthly = await getMonthlyRevenue(tenant.id, 12);
    const currentMonth = monthly[monthly.length - 1];
    check(
      "ingresos mes a mes: incluye 12 meses y suma el corte sin sello del invitado",
      monthly.length === 12 &&
        monthly.every((m, i) => i === 0 || m.key > monthly[i - 1].key) &&
        currentMonth.income >= 9000 &&
        currentMonth.count >= 2,
      { monthly, currentMonth },
    );
  }

  // (15) Notificaciones push: mensajes, claves VAPID y suscripciones
  {
    const summary3 = buildDailySummaryMessage(3, "2026-12-31");
    const summary1 = buildDailySummaryMessage(1, "2026-12-31");
    const summary0 = buildDailySummaryMessage(0, "2026-12-31");
    const reminder = buildAppointmentReminderMessage({
      time: "15:30",
      personName: "Juan Pérez",
      dateKey: "2026-12-31",
      appointmentId: "appt-1",
    });
    check(
      "notificaciones: resumen 6 a.m. informa la cantidad de turnos del día",
      summary3.body === "Hoy tenés 3 turnos agendados." &&
        summary1.body === "Hoy tenés 1 turno agendado." &&
        summary0.body === "Hoy no tenés turnos agendados." &&
        summary3.url === "/panel/agenda?view=day&date=2026-12-31",
      { summary3, summary1, summary0 },
    );
    check(
      "notificaciones: aviso 10 min antes indica hora y persona del turno",
      reminder.body ===
        "A las 15:30 hs tenés un turno agendado con Juan Pérez." &&
        reminder.title === "Turno en 10 minutos" &&
        reminder.tag === "turno-appt-1",
      reminder,
    );
    check(
      "notificaciones: fecha argentina del resumen",
      argentinaDateKey(new Date("2026-12-31T02:30:00.000Z")) === "2026-12-30",
      argentinaDateKey(new Date("2026-12-31T02:30:00.000Z")),
    );

    const keys1 = await getOrCreateVapidKeys();
    const keys2 = await getOrCreateVapidKeys();
    check(
      "notificaciones: claves VAPID persistentes y reutilizables",
      keys1.publicKey.length > 40 &&
        keys1.privateKey.length > 20 &&
        keys1.publicKey === keys2.publicKey &&
        keys1.privateKey === keys2.privateKey,
    );

    const endpoint = `https://push.example.test/${slug}`;
    await savePushSubscription({
      userId: admin.id,
      tenantId: tenant.id,
      endpoint,
      p256dh: "x".repeat(30),
      auth: "y".repeat(16),
      userAgent: "smoke",
    });
    const saved = await prisma.pushSubscription.findUnique({
      where: { endpoint },
    });
    check(
      "notificaciones: suscripción guardada para el usuario y su barbería",
      saved?.userId === admin.id && saved?.tenantId === tenant.id,
      saved,
    );
    await removePushSubscription({ userId: "otro-usuario", endpoint });
    const stillThere = await prisma.pushSubscription.findUnique({
      where: { endpoint },
    });
    await removePushSubscription({ userId: admin.id, endpoint });
    const removed = await prisma.pushSubscription.findUnique({
      where: { endpoint },
    });
    check(
      "notificaciones: baja de suscripción respeta el usuario dueño",
      stillThere !== null && removed === null,
      { stillThere, removed },
    );
  }

  // limpieza
  await prisma.tenant.delete({ where: { id: tenant.id } });
  console.log("\n(Limpieza de datos de prueba completada)");

  console.log(`\n=== RESULTADO: ${passed} ok, ${failed} fallas ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Error en smoke test:", e);
  process.exit(1);
});
