import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { hasModule } from "@/lib/modules";
import { logAudit } from "./audit";
import { argentinaDayRange } from "@/lib/utils";

function isUniqueError(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
  );
}

function isConflictError(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034"
  );
}

async function isLoyaltyEnabled(
  tx: Prisma.TransactionClient,
  tenantId: string,
): Promise<boolean> {
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { modules: true },
  });
  return hasModule(tenant?.modules, "FIDELIZACION");
}

/** Suma un sello a la tarjeta y, si corresponde, genera un premio. */
async function grantStamp(
  tx: Prisma.TransactionClient,
  tenantId: string,
  customerId: string,
  visitId: string,
) {
  const settings = await tx.tenantSettings.findUnique({ where: { tenantId } });
  const stampsPer = settings?.stampsPerReward ?? 5;

  // Un corte/visita solo puede generar un sello (además del unique en DB).
  const existingStamp = await tx.loyaltyStamp.findUnique({ where: { visitId } });
  if (existingStamp) {
    throw new AppError("Este corte ya tiene un sello acreditado.", 409);
  }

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

/**
 * Finaliza un turno (Asistió) → registra el corte y acredita un sello.
 * Si el turno no tenía cliente vinculado, se debe indicar customerId (resuelto por DNI).
 */
export async function completeAppointment(input: {
  tenantId: string;
  appointmentId: string;
  userId: string;
  serviceId?: string;
  price?: number;
  /** Cliente a vincular cuando el turno se cargó solo con nombre y apellido. */
  customerId?: string;
  /**
   * Finaliza el turno sin acreditar sello (para barberías que no usan
   * fidelización o atenciones puntuales). Si el turno no tiene cliente, se
   * marca como completado sin crear un corte en la ficha.
   */
  skipStamp?: boolean;
}) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const appt = await tx.appointment.findFirst({
          where: { id: input.appointmentId, tenantId: input.tenantId },
          include: { service: true },
        });
        if (!appt) throw new AppError("Turno no encontrado.", 404);
        if (appt.status === "COMPLETED")
          throw new AppError("Este turno ya fue finalizado.", 400);
        if (appt.status !== "PENDING") {
          throw new AppError(
            "No se puede finalizar un turno cancelado o marcado como ausente.",
            400,
          );
        }

        const customerId = appt.customerId ?? input.customerId ?? null;

        const service = input.serviceId
          ? await tx.service.findFirst({
              where: { id: input.serviceId, tenantId: input.tenantId },
            })
          : appt.service;
        if (!service) throw new AppError("Servicio no encontrado.", 404);

        if (input.price != null) {
          if (!Number.isFinite(input.price) || input.price < 0) {
            throw new AppError("Precio inválido.", 400);
          }
        }
        const price = input.price != null ? input.price : appt.price;

        const alreadyVisited = await tx.visit.findUnique({
          where: { appointmentId: appt.id },
          select: { id: true },
        });
        if (alreadyVisited) {
          throw new AppError("Este turno ya tiene un corte registrado.", 409);
        }

        if (customerId) {
          const customer = await tx.customer.findFirst({
            where: { id: customerId, tenantId: input.tenantId },
          });
          if (!customer) throw new AppError("Cliente no encontrado.", 404);
        } else if (!input.skipStamp) {
          throw new AppError(
            "Este turno no tiene un cliente vinculado. Ingresá el DNI para acreditarlo y sumar el sello.",
            400,
          );
        }

        // Finalizar sin cliente ni DNI: se marca el turno como completado sin
        // crear visita en una ficha (no hay cliente al cual asociarla).
        if (!customerId) {
          await tx.appointment.update({
            where: { id: appt.id },
            data: {
              status: "COMPLETED",
              serviceId: service.id,
              price,
            },
          });

          await tx.serviceRequest.updateMany({
            where: {
              tenantId: input.tenantId,
              appointmentId: appt.id,
              status: "PENDING",
            },
            data: {
              status: "REJECTED",
              rejectionReason:
                "El turno fue finalizado directamente por la barbería.",
              resolvedAt: new Date(),
              resolvedByUserId: input.userId,
              dedupeKey: null,
            },
          });

          return { visit: null, reward: null };
        }

        const visit = await tx.visit.create({
          data: {
            tenantId: input.tenantId,
            customerId,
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
          data: {
            status: "COMPLETED",
            customerId,
            guestName: null,
            guestLastName: null,
            serviceId: service.id,
            price,
          },
        });

        // Si había una solicitud QR pendiente para este turno, queda rechazada
        // (la atención ya se acreditó directamente desde el panel).
        await tx.serviceRequest.updateMany({
          where: {
            tenantId: input.tenantId,
            appointmentId: appt.id,
            status: "PENDING",
          },
          data: {
            status: "REJECTED",
            rejectionReason: "El turno fue finalizado directamente por la barbería.",
            resolvedAt: new Date(),
            resolvedByUserId: input.userId,
            dedupeKey: null,
          },
        });

        let reward = null;
        if (!input.skipStamp && (await isLoyaltyEnabled(tx, input.tenantId))) {
          const r = await grantStamp(tx, input.tenantId, customerId, visit.id);
          reward = r.reward;
        }

        return { visit, reward };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (isUniqueError(e) || isConflictError(e)) {
      throw new AppError(
        "Este turno ya fue finalizado o tiene un conflicto de concurrencia. Actualizá la agenda e intentá nuevamente.",
        409,
      );
    }
    throw e;
  }
}

/** Registra un corte manual (sin turno) y acredita un sello si fidelización está activo. */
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
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new AppError("Precio inválido.", 400);
  }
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
      if (!isFree && (await isLoyaltyEnabled(tx, input.tenantId))) {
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
  const tenant = await prisma.tenant.findUnique({
    where: { id: input.tenantId },
    select: { modules: true },
  });
  if (!hasModule(tenant?.modules, "FIDELIZACION")) {
    throw new AppError(
      "El módulo de Fidelización no está habilitado para esta barbería.",
      403,
    );
  }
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

/**
 * Confirma una solicitud de sello QR y acredita exactamente un sello.
 * - La solicitud debe estar PENDING (no se puede confirmar dos veces).
 * - Si tiene turno, el turno debe seguir PENDING, pertenecer al cliente y no tener otro corte.
 * - Si es walk-in, se valida que no exista ya un corte pago del mismo servicio hoy.
 * - El precio/servicio/barbero salen de los snapshots/turno, nunca del navegador.
 */
export async function confirmServiceRequest(input: {
  tenantId: string;
  requestId: string;
  userId: string;
  /** Barbero que confirma: solo se usa si la solicitud no tiene barbero asignado. */
  barberId?: string;
  /** Si quien confirma es BARBER, solo puede operar solicitudes propias (o sin asignar). */
  barberScopeId?: string;
}) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const req = await tx.serviceRequest.findFirst({
          where: { id: input.requestId, tenantId: input.tenantId },
          include: {
            service: true,
            appointment: { include: { service: true } },
          },
        });
        if (!req) throw new AppError("Solicitud no encontrada.", 404);
        if (req.status !== "PENDING") {
          throw new AppError("La solicitud ya fue procesada.", 409);
        }
        if (
          input.barberScopeId &&
          req.barberId &&
          req.barberId !== input.barberScopeId
        ) {
          throw new AppError(
            "No podés acreditar solicitudes de otro barbero.",
            403,
          );
        }
        if (!(await isLoyaltyEnabled(tx, input.tenantId))) {
          throw new AppError(
            "El módulo de Fidelización no está habilitado para esta barbería.",
            403,
          );
        }

        let customerId = req.customerId;
        let serviceId = req.serviceId;
        let serviceName = req.serviceNameSnapshot ?? req.service.name;
        let price: Prisma.Decimal | number =
          req.priceSnapshot ?? req.service.price;
        let barberId: string | null = req.barberId ?? input.barberId ?? null;
        let appointmentId: string | null = null;
        let isGuestAppointment = false;
        let linkedGuestName: string | null = null;

        if (req.type === "WITH_APPOINTMENT" || req.appointmentId) {
          const appt = req.appointment;
          if (!appt || appt.tenantId !== input.tenantId) {
            throw new AppError("El turno vinculado ya no existe.", 409);
          }
          // Turno ya vinculado al cliente, o turno cargado sin DNI (invitado)
          // que el cliente reclamó y ahora el barbero confirma.
          if (appt.customerId !== null && appt.customerId !== req.customerId) {
            throw new AppError(
              "El turno vinculado no pertenece al cliente de la solicitud.",
              409,
            );
          }
          isGuestAppointment = appt.customerId === null;
          if (isGuestAppointment) {
            linkedGuestName =
              `${appt.guestName ?? ""} ${appt.guestLastName ?? ""}`.trim() ||
              null;
          }
          if (appt.status === "COMPLETED") {
            throw new AppError(
              "El turno ya fue finalizado o acreditado. No se puede acreditar otro sello.",
              409,
            );
          }
          if (appt.status === "CANCELLED") {
            throw new AppError("El turno vinculado está cancelado.", 409);
          }
          if (appt.status === "NO_SHOW") {
            throw new AppError(
              "El turno vinculado fue marcado como ausente.",
              409,
            );
          }
          const visitForAppt = await tx.visit.findUnique({
            where: { appointmentId: appt.id },
            select: { id: true },
          });
          if (visitForAppt) {
            throw new AppError(
              "El turno ya tiene un corte acreditado. No se puede acreditar otro sello.",
              409,
            );
          }
          customerId = req.customerId;
          serviceId = appt.serviceId;
          serviceName = appt.service?.name ?? serviceName;
          price = appt.price;
          barberId = appt.barberId;
          appointmentId = appt.id;
        } else if (barberId) {
          const barber = await tx.barber.findFirst({
            where: { id: barberId, tenantId: input.tenantId },
            select: { id: true },
          });
          if (!barber) throw new AppError("Barbero no encontrado.", 404);
        }

        // Evita acreditar dos veces la misma atención si ya existe un corte pago
        // de ese servicio para el cliente en el día (ej. corte manual + QR).
        const today = argentinaDayRange();
        const duplicateVisit = await tx.visit.findFirst({
          where: {
            tenantId: input.tenantId,
            customerId,
            serviceId,
            isFree: false,
            date: { gte: today.start, lt: today.end },
          },
          select: { id: true },
        });
        if (duplicateVisit) {
          throw new AppError(
            "Ya existe un corte registrado hoy para este cliente con ese servicio. No se puede acreditar otro sello por la misma atención.",
            409,
          );
        }

        if (appointmentId) {
          // Si el turno se cargó sin DNI, se vincula recién acá al cliente que
          // lo reclamó; el filtro customerId: null evita que dos clientes lo
          // tomen en simultáneo.
          const completed = await tx.appointment.updateMany({
            where: {
              id: appointmentId,
              tenantId: input.tenantId,
              status: "PENDING",
              ...(isGuestAppointment ? { customerId: null } : {}),
            },
            data: isGuestAppointment
              ? {
                  status: "COMPLETED",
                  customerId,
                  guestName: null,
                  guestLastName: null,
                }
              : { status: "COMPLETED" },
          });
          if (completed.count !== 1) {
            throw new AppError(
              isGuestAppointment
                ? "El turno ya fue vinculado a otro cliente o no está pendiente."
                : "El turno ya no está pendiente y no puede acreditarse.",
              409,
            );
          }
        }

        const visit = await tx.visit.create({
          data: {
            tenantId: input.tenantId,
            customerId,
            barberId,
            serviceId,
            appointmentId,
            date: new Date(),
            price,
            isFree: false,
            serviceNameSnapshot: serviceName,
            createdByUserId: input.userId,
          },
        });

        const resolved = await tx.serviceRequest.updateMany({
          where: {
            id: req.id,
            tenantId: input.tenantId,
            status: "PENDING",
          },
          data: {
            status: "CONFIRMED",
            visitId: visit.id,
            resolvedAt: new Date(),
            resolvedByUserId: input.userId,
            dedupeKey: null,
          },
        });
        if (resolved.count !== 1) {
          throw new AppError("La solicitud ya fue procesada.", 409);
        }

        const { reward } = await grantStamp(
          tx,
          input.tenantId,
          customerId,
          visit.id,
        );

        return {
          visit,
          reward,
          customerId,
          appointmentId,
          type: req.type,
          serviceName,
          requestId: req.id,
          isGuestAppointment,
          linkedGuestName,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (isUniqueError(e) || isConflictError(e)) {
      throw new AppError(
        "La solicitud ya fue procesada o existe un conflicto de concurrencia. Actualizá la lista e intentá nuevamente.",
        409,
      );
    }
    throw e;
  }
}

/** Rechaza una solicitud pendiente (no acredita sello ni visita). */
export async function rejectServiceRequest(input: {
  tenantId: string;
  requestId: string;
  userId: string;
  reason?: string;
  barberScopeId?: string;
}) {
  const reason = input.reason?.trim() ? input.reason.trim().slice(0, 300) : null;
  try {
    return await prisma.$transaction(
      async (tx) => {
        const req = await tx.serviceRequest.findFirst({
          where: { id: input.requestId, tenantId: input.tenantId },
          include: { appointment: { select: { customerId: true } } },
        });
        if (!req) throw new AppError("Solicitud no encontrada.", 404);
        if (
          input.barberScopeId &&
          req.barberId &&
          req.barberId !== input.barberScopeId
        ) {
          throw new AppError(
            "No podés rechazar solicitudes de otro barbero.",
            403,
          );
        }
        // Si el turno era invitado (sin DNI), al rechazar la solicitud se libera
        // el turno para que el cliente correcto pueda reclamarlo. Los snapshots
        // de la solicitud se conservan en el historial.
        const unlinkedGuestAppointment =
          req.appointmentId !== null &&
          req.appointment !== null &&
          req.appointment.customerId === null;
        const res = await tx.serviceRequest.updateMany({
          where: {
            id: req.id,
            tenantId: input.tenantId,
            status: "PENDING",
          },
          data: {
            status: "REJECTED",
            rejectionReason: reason,
            resolvedAt: new Date(),
            resolvedByUserId: input.userId,
            dedupeKey: null,
            ...(unlinkedGuestAppointment ? { appointmentId: null } : {}),
          },
        });
        if (res.count !== 1) {
          throw new AppError("La solicitud ya fue procesada.", 409);
        }
        return {
          customerId: req.customerId,
          appointmentId: req.appointmentId,
          type: req.type,
          rejectionReason: reason,
          unlinkedGuestAppointment,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (isConflictError(e)) {
      throw new AppError(
        "La solicitud ya fue procesada o existe un conflicto de concurrencia. Actualizá la lista e intentá nuevamente.",
        409,
      );
    }
    throw e;
  }
}
