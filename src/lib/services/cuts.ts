import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { logAudit } from "./audit";

/** Suma un sello a la tarjeta y, si corresponde, genera un premio. */
async function grantStamp(
  tx: Prisma.TransactionClient,
  tenantId: string,
  customerId: string,
  visitId: string,
) {
  const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
  const stampsPer = settings?.stampsPerReward ?? 5;

  let card = await tx.loyaltyCard.findUnique({ where: { customerId } });
  if (!card) {
    card = await tx.loyaltyCard.create({ data: { tenantId, customerId } });
  }

  await tx.loyaltyStamp.create({
    data: { tenantId, cardId: card.id, visitId, customerId },
  });

  let stampsCurrent = card.stampsCurrent + 1;
  let rewardsAvailable = card.rewardsAvailable;
  let reward = null;

  if (stampsCurrent >= stampsPer) {
    stampsCurrent = 0;
    rewardsAvailable += 1;
    reward = await tx.reward.create({
      data: { tenantId, cardId: card.id },
    });
  }

  await tx.loyaltyCard.update({
    where: { id: card.id },
    data: {
      stampsCurrent,
      rewardsAvailable,
      totalStamps: { increment: 1 },
    },
  });

  return { reward };
}

/** Finaliza un turno → registra el corte, suma sello y verifica premio. */
export async function completeAppointment(input: {
  tenantId: string;
  appointmentId: string;
  userId: string;
  serviceId?: string;
  price?: number;
}) {
  return prisma.$transaction(
    async (tx) => {
      const appt = await tx.appointment.findFirst({
        where: { id: input.appointmentId, tenantId: input.tenantId },
        include: { service: true },
      });
      if (!appt) throw new AppError("Turno no encontrado.", 404);
      if (appt.status === "COMPLETED")
        throw new AppError("Este turno ya fue finalizado.", 400);

      const service = input.serviceId
        ? await tx.service.findFirst({
            where: { id: input.serviceId, tenantId: input.tenantId },
          })
        : appt.service;
      if (!service) throw new AppError("Servicio no encontrado.", 404);

      const price = input.price != null ? input.price : appt.price;

      const visit = await tx.visit.create({
        data: {
          tenantId: input.tenantId,
          customerId: appt.customerId,
          barberId: appt.barberId,
          serviceId: service.id,
          appointmentId: appt.id,
          date: new Date(),
          price,
          isFree: false,
          serviceNameSnapshot: service.name,
          createdByUserId: input.userId,
        },
      });

      await tx.appointment.update({
        where: { id: appt.id },
        data: { status: "COMPLETED" },
      });

      const { reward } = await grantStamp(
        tx,
        input.tenantId,
        appt.customerId,
        visit.id,
      );

      return { visit, reward };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

/** Registra un corte manual (sin turno). */
export async function registerManualCut(input: {
  tenantId: string;
  customerId: string;
  serviceId?: string;
  barberId?: string;
  price: number;
  notes?: string;
  userId: string;
  isFree?: boolean;
}) {
  return prisma.$transaction(
    async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, tenantId: input.tenantId },
      });
      if (!customer) throw new AppError("Cliente no encontrado.", 404);

      let service = null;
      if (input.serviceId) {
        service = await tx.service.findFirst({
          where: { id: input.serviceId, tenantId: input.tenantId },
        });
        if (!service) throw new AppError("Servicio no encontrado.", 404);
      }
      if (input.barberId) {
        const barber = await tx.barber.findFirst({
          where: { id: input.barberId, tenantId: input.tenantId },
        });
        if (!barber) throw new AppError("Barbero no encontrado.", 404);
      }

      const isFree = input.isFree ?? false;

      const visit = await tx.visit.create({
        data: {
          tenantId: input.tenantId,
          customerId: input.customerId,
          barberId: input.barberId,
          serviceId: service?.id,
          date: new Date(),
          price: isFree ? 0 : input.price,
          isFree,
          serviceNameSnapshot: service?.name ?? "Corte",
          notes: input.notes,
          createdByUserId: input.userId,
        },
      });

      let reward = null;
      if (!isFree) {
        const r = await grantStamp(tx, input.tenantId, input.customerId, visit.id);
        reward = r.reward;
      }

      return { visit, reward };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

/** Canjea un premio (corte gratis). */
export async function redeemReward(input: {
  tenantId: string;
  rewardId: string;
  userId: string;
  serviceId?: string;
  barberId?: string;
}) {
  return prisma.$transaction(
    async (tx) => {
      const reward = await tx.reward.findFirst({
        where: { id: input.rewardId, tenantId: input.tenantId },
        include: { card: true },
      });
      if (!reward) throw new AppError("Premio no encontrado.", 404);
      if (reward.status !== "AVAILABLE")
        throw new AppError("Este premio ya fue canjeado.", 400);

      let service = null;
      if (input.serviceId) {
        service = await tx.service.findFirst({
          where: { id: input.serviceId, tenantId: input.tenantId },
        });
      }

      const visit = await tx.visit.create({
        data: {
          tenantId: input.tenantId,
          customerId: reward.card.customerId,
          barberId: input.barberId,
          serviceId: service?.id,
          date: new Date(),
          price: 0,
          isFree: true,
          serviceNameSnapshot: service?.name ?? "Corte gratis",
          createdByUserId: input.userId,
          rewardId: reward.id,
        },
      });

      await tx.reward.update({
        where: { id: reward.id },
        data: {
          status: "REDEEMED",
          redeemedAt: new Date(),
          redeemedByUserId: input.userId,
        },
      });

      await tx.loyaltyCard.update({
        where: { id: reward.cardId },
        data: {
          rewardsAvailable: { decrement: 1 },
          rewardsRedeemed: { increment: 1 },
          totalFreeCuts: { increment: 1 },
        },
      });

      return { visit, rewardId: reward.id };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function logCutAudit(input: {
  tenantId: string;
  userId: string;
  action: string;
  entityId: string;
}) {
  await logAudit({
    tenantId: input.tenantId,
    userId: input.userId,
    action: input.action,
    entity: "Visit",
    entityId: input.entityId,
  });
}

/** Confirma una solicitud de sello (QR / sin turno) → registra el corte y el sello. */
export async function confirmServiceRequest(input: {
  tenantId: string;
  requestId: string;
  userId: string;
  price?: number;
  /** Barbero que confirma: se usa si la solicitud no tiene barbero asignado. */
  barberId?: string;
}) {
  return prisma.$transaction(
    async (tx) => {
      const req = await tx.serviceRequest.findFirst({
        where: { id: input.requestId, tenantId: input.tenantId },
        include: { service: true },
      });
      if (!req) throw new AppError("Solicitud no encontrada.", 404);
      if (req.status !== "PENDING")
        throw new AppError("La solicitud ya fue procesada.", 400);

      const price =
        input.price != null ? input.price : (req.service?.price ?? 0);

      const visit = await tx.visit.create({
        data: {
          tenantId: input.tenantId,
          customerId: req.customerId,
          barberId: req.barberId ?? input.barberId ?? null,
          serviceId: req.serviceId,
          date: new Date(),
          price,
          isFree: false,
          serviceNameSnapshot: req.service?.name,
          createdByUserId: input.userId,
        },
      });

      const { reward } = await grantStamp(
        tx,
        input.tenantId,
        req.customerId,
        visit.id,
      );

      await tx.serviceRequest.update({
        where: { id: req.id },
        data: { status: "CONFIRMED" },
      });

      return { visit, reward };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
