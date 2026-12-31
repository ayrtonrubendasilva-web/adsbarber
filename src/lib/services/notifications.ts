import * as webpush from "web-push";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, argentinaDayRange, formatTime24 } from "@/lib/utils";

const MAX_SUBSCRIPTIONS_PER_USER = 10;
const REMINDER_MINUTES = 10;
const DAILY_SUMMARY_HOUR = 6;

function isUniqueError(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
  );
}

export function argentinaDateKey(reference: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(reference);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function argentinaHour(reference: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(reference);
  return Number(parts.find((part) => part.type === "hour")?.value ?? 0);
}

function getVapidSubject(): string {
  const explicit = process.env.VAPID_SUBJECT?.trim();
  if (explicit) return explicit;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).protocol === "https:") return appUrl;
    } catch {
      // URL inválida: se usa el contacto por defecto.
    }
  }
  return "mailto:admin@adsbarber.com";
}

export type VapidKeys = { publicKey: string; privateKey: string };

/**
 * Devuelve las claves VAPID configuradas por entorno o las genera una sola
 * vez y las persiste en la base, para que las notificaciones funcionen sin
 * configuración manual adicional.
 */
export async function getOrCreateVapidKeys(): Promise<VapidKeys> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  const existing = await prisma.pushConfig.findUnique({
    where: { id: "default" },
    select: { publicKey: true, privateKey: true },
  });
  if (existing) return existing;

  const generated = webpush.generateVAPIDKeys();
  try {
    const created = await prisma.pushConfig.create({
      data: {
        id: "default",
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
      },
      select: { publicKey: true, privateKey: true },
    });
    return created;
  } catch (e) {
    if (isUniqueError(e)) {
      const raced = await prisma.pushConfig.findUnique({
        where: { id: "default" },
        select: { publicKey: true, privateKey: true },
      });
      if (raced) return raced;
    }
    throw e;
  }
}

export async function savePushSubscription(input: {
  userId: string;
  tenantId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const previous = await tx.pushSubscription.findUnique({
      where: { endpoint: input.endpoint },
      select: { id: true, userId: true },
    });

    // Si el dispositivo cambió de usuario, se limpian los envíos previos para
    // que el nuevo usuario reciba sus notificaciones sin colisiones de clave.
    if (previous && previous.userId !== input.userId) {
      await tx.notificationDelivery.deleteMany({
        where: { subscriptionId: previous.id },
      });
    }

    const subscription = await tx.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: {
        userId: input.userId,
        tenantId: input.tenantId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
      },
      update: {
        userId: input.userId,
        tenantId: input.tenantId,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
      },
    });

    const oldSubscriptions = await tx.pushSubscription.findMany({
      where: { userId: input.userId },
      orderBy: { updatedAt: "desc" },
      skip: MAX_SUBSCRIPTIONS_PER_USER,
      select: { id: true },
    });
    if (oldSubscriptions.length > 0) {
      await tx.pushSubscription.deleteMany({
        where: { id: { in: oldSubscriptions.map((sub) => sub.id) } },
      });
    }

    return subscription;
  });
}

export async function removePushSubscription(input: {
  userId: string;
  endpoint: string;
}) {
  await prisma.pushSubscription.deleteMany({
    where: { userId: input.userId, endpoint: input.endpoint },
  });
}

export type PushNotificationPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export function buildDailySummaryMessage(
  count: number,
  dateKey: string,
): PushNotificationPayload {
  const safeCount = Math.max(0, Math.trunc(count));
  const body =
    safeCount === 0
      ? "Hoy no tenés turnos agendados."
      : `Hoy tenés ${safeCount} turno${safeCount === 1 ? "" : "s"} agendado${safeCount === 1 ? "" : "s"}.`;
  return {
    title: "Resumen del día",
    body,
    url: `/panel/agenda?view=day&date=${dateKey}`,
    tag: `resumen-${dateKey}`,
  };
}

export function buildAppointmentReminderMessage(input: {
  time: string;
  personName: string;
  dateKey: string;
  appointmentId: string;
}): PushNotificationPayload {
  return {
    title: "Turno en 10 minutos",
    body: `A las ${input.time} hs tenés un turno agendado con ${input.personName}.`,
    url: `/panel/agenda?view=day&date=${input.dateKey}`,
    tag: `turno-${input.appointmentId}`,
  };
}

async function sendPush(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: PushNotificationPayload,
  vapid: VapidKeys,
): Promise<void> {
  await webpush.sendNotification(
    {
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    },
    JSON.stringify({
      ...payload,
      renotify: true,
    }),
    {
      vapidDetails: {
        subject: getVapidSubject(),
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
      TTL: 60 * 60,
      urgency: "high",
      timeout: 10_000,
    },
  );
}

type SubscriptionTarget = {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

async function deliverOnce(
  subscription: SubscriptionTarget,
  claim: { key: string; kind: string },
  payload: PushNotificationPayload,
  vapid: VapidKeys,
): Promise<"sent" | "duplicate" | "failed"> {
  // Se reclama el envío antes de mandarlo: la clave única por suscripción
  // evita duplicados si el scheduler se solapa o hay más de una instancia.
  try {
    await prisma.notificationDelivery.create({
      data: {
        subscriptionId: subscription.id,
        userId: subscription.userId,
        key: claim.key,
        kind: claim.kind,
      },
    });
  } catch (e) {
    if (isUniqueError(e)) return "duplicate";
    throw e;
  }

  try {
    await sendPush(subscription, payload, vapid);
    return "sent";
  } catch (e) {
    const statusCode = (e as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      // La suscripción ya no existe en el navegador: se elimina.
      await prisma.pushSubscription
        .deleteMany({ where: { id: subscription.id } })
        .catch(() => undefined);
      return "failed";
    }
    // Error transitorio: se libera el reclamo para reintentar en la próxima vuelta.
    await prisma.notificationDelivery
      .deleteMany({
        where: { subscriptionId: subscription.id, key: claim.key },
      })
      .catch(() => undefined);
    console.warn(
      `[notifications] No se pudo enviar "${claim.kind}" (${statusCode ?? "sin código"}).`,
    );
    return "failed";
  }
}

/**
 * Revisa los turnos y envía:
 *  - A las 6:00 (hora Argentina): resumen con la cantidad de turnos del día.
 *  - 10 minutos antes de cada turno pendiente: aviso con hora y cliente.
 *
 * Los usuarios ADMIN reciben todos los turnos de la barbería; los BARBER,
 * solo los turnos de su perfil de barbero.
 */
export async function processScheduledNotifications(
  now: Date = new Date(),
): Promise<{ sent: number; duplicates: number; failed: number }> {
  const subscriptions = await prisma.pushSubscription.findMany({
    where: {
      user: {
        status: "ACTIVE",
        role: { in: ["ADMIN", "BARBER"] },
      },
      tenant: {
        status: "ACTIVE",
        modules: { has: "AGENDA" },
      },
    },
    select: {
      id: true,
      userId: true,
      tenantId: true,
      endpoint: true,
      p256dh: true,
      auth: true,
      user: {
        select: {
          id: true,
          role: true,
          tenantId: true,
          barberProfile: { select: { id: true } },
        },
      },
    },
  });

  const stats = { sent: 0, duplicates: 0, failed: 0 };
  if (subscriptions.length === 0) return stats;

  const { start, end } = argentinaDayRange(now);
  const todayKey = argentinaDateKey(now);
  const summaryDue = argentinaHour(now) === DAILY_SUMMARY_HOUR;
  const reminderWindowEnd = new Date(now.getTime() + REMINDER_MINUTES * 60_000);

  let vapid: VapidKeys | null = null;
  const getVapid = async () => {
    if (!vapid) vapid = await getOrCreateVapidKeys();
    return vapid;
  };

  const dailyCountCache = new Map<string, number>();
  const upcomingCache = new Map<
    string,
    Array<{
      id: string;
      startsAt: Date;
      customer: { name: string; lastName: string } | null;
      guestName: string | null;
      guestLastName: string | null;
    }>
  >();

  const scopeKey = (tenantId: string, barberId: string | null) =>
    `${tenantId}:${barberId ?? "all"}`;

  const dailyCount = async (tenantId: string, barberId: string | null) => {
    const key = scopeKey(tenantId, barberId);
    const cached = dailyCountCache.get(key);
    if (cached !== undefined) return cached;
    const count = await prisma.appointment.count({
      where: {
        tenantId,
        status: "PENDING",
        startsAt: { gte: start, lt: end },
        ...(barberId ? { barberId } : {}),
      },
    });
    dailyCountCache.set(key, count);
    return count;
  };

  const upcomingAppointments = async (
    tenantId: string,
    barberId: string | null,
  ) => {
    const key = scopeKey(tenantId, barberId);
    const cached = upcomingCache.get(key);
    if (cached) return cached;
    const rows = await prisma.appointment.findMany({
      where: {
        tenantId,
        status: "PENDING",
        startsAt: { gt: now, lte: reminderWindowEnd },
        ...(barberId ? { barberId } : {}),
      },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        startsAt: true,
        customer: { select: { name: true, lastName: true } },
        guestName: true,
        guestLastName: true,
      },
    });
    upcomingCache.set(key, rows);
    return rows;
  };

  for (const subscription of subscriptions) {
    // Nunca notificar datos de una barbería anterior si el usuario cambió de tenant.
    if (subscription.user.tenantId !== subscription.tenantId) continue;

    let barberId: string | null = null;
    if (subscription.user.role === "BARBER") {
      barberId = subscription.user.barberProfile?.id ?? null;
      if (!barberId) continue;
    }

    const target: SubscriptionTarget = {
      id: subscription.id,
      userId: subscription.userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
    };

    if (summaryDue) {
      const count = await dailyCount(subscription.tenantId, barberId);
      const result = await deliverOnce(
        target,
        { key: `daily:${todayKey}`, kind: "DAILY_SUMMARY" },
        buildDailySummaryMessage(count, todayKey),
        await getVapid(),
      );
      stats[result === "sent" ? "sent" : result === "duplicate" ? "duplicates" : "failed"]++;
    }

    const appointments = await upcomingAppointments(
      subscription.tenantId,
      barberId,
    );
    for (const appointment of appointments) {
      const personName = appointment.customer
        ? `${appointment.customer.name} ${appointment.customer.lastName}`.trim()
        : `${appointment.guestName ?? ""} ${appointment.guestLastName ?? ""}`.trim() ||
          "Cliente sin nombre";
      const appointmentDateKey = argentinaDateKey(appointment.startsAt);
      const result = await deliverOnce(
        target,
        { key: `appt:${appointment.id}:10m`, kind: "APPOINTMENT_REMINDER" },
        buildAppointmentReminderMessage({
          time: formatTime24(appointment.startsAt),
          personName,
          dateKey: appointmentDateKey,
          appointmentId: appointment.id,
        }),
        await getVapid(),
      );
      stats[result === "sent" ? "sent" : result === "duplicate" ? "duplicates" : "failed"]++;
    }
  }

  return stats;
}
