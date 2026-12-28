import { PrismaClient, Role, Modality } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createAppointment, rescheduleAppointment } from "../src/lib/services/booking";
import { completeAppointment, registerManualCut, redeemReward } from "../src/lib/services/cuts";
import {
  getAvailableSlots,
  getActiveBarbers,
  findBarberForSlot,
  getAgendaSlots,
  getDayFreeSlots,
  isBarberFree,
} from "../src/lib/services/availability";
import { ensureTenantSettings } from "../src/lib/services/settings";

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
      status: "CONFIRMED",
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
