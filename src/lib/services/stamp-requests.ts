import { Prisma, type ServiceRequestType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { hasModule } from "@/lib/modules";
import { argentinaDayRange, toNumber, shortCode } from "@/lib/utils";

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

export const WALK_IN_LABEL = "Atención por orden de llegada — Sin turno previo.";

export type StampReceipt = {
  tenantName: string;
  type: ServiceRequestType;
  appointmentId: string | null;
  appointmentCode: string | null;
  customerName: string;
  customerLastName: string;
  dni: string;
  /** Nombre con el que se cargó un turno sin DNI (solo si aplica). */
  guestName: string | null;
  serviceId: string;
  serviceName: string;
  barberId: string | null;
  barberName: string | null;
  dateTime: string;
  price: number;
  discount: number;
  total: number;
  attentionLabel: string;
  notes: string | null;
};

export type StampRequestInputData = {
  tenantId: string;
  customerId: string;
  type: ServiceRequestType;
  appointmentId?: string;
  serviceId?: string;
  barberId?: string;
};

type Tx = Prisma.TransactionClient;

type ResolvedContext = {
  receipt: StampReceipt;
  appointmentId: string | null;
  dedupeKey: string | null;
  serviceId: string;
  barberId: string | null;
  price: Prisma.Decimal | number;
  serviceName: string;
  serviceDate: Date;
  notes: string | null;
};

async function resolveContext(
  tx: Tx,
  input: StampRequestInputData,
): Promise<ResolvedContext> {
  const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new AppError("Barbería no disponible.", 404);
  }
  if (!hasModule(tenant.modules, "FIDELIZACION")) {
    throw new AppError(
      "El módulo de Fidelización no está habilitado para esta barbería.",
      403,
    );
  }

  const customer = await tx.customer.findFirst({
    where: { id: input.customerId, tenantId: input.tenantId },
  });
  if (!customer) {
    throw new AppError(
      "Tu identificación no es válida para esta barbería. Volvé a ingresar.",
      401,
    );
  }

  if (input.type === "WITH_APPOINTMENT") {
    if (!input.appointmentId) {
      throw new AppError("Seleccioná el turno que querés acreditar.", 400);
    }
    const appt = await tx.appointment.findFirst({
      where: { id: input.appointmentId, tenantId: input.tenantId },
      include: {
        service: true,
        barber: { include: { user: { select: { name: true, lastName: true } } } },
        visit: { select: { id: true } },
        serviceRequest: { select: { id: true, status: true } },
      },
    });
    // Se acepta el turno si ya está vinculado a este cliente o si se cargó
    // solo con nombre y apellido (sin DNI) y todavía no tiene cliente asignado.
    if (!appt || (appt.customerId !== null && appt.customerId !== customer.id)) {
      throw new AppError(
        "El turno seleccionado no existe o no te pertenece en esta barbería.",
        404,
      );
    }
    const isGuestAppointment = appt.customerId === null;
    if (isGuestAppointment) {
      // Los turnos cargados sin DNI solo se pueden reclamar el mismo día.
      const today = argentinaDayRange();
      if (appt.startsAt < today.start || appt.startsAt >= today.end) {
        throw new AppError(
          "Solo podés reclamar turnos cargados sin DNI correspondientes al día de hoy.",
          409,
        );
      }
    }
    if (appt.status === "COMPLETED" || appt.visit) {
      throw new AppError(
        "Este turno ya fue acreditado. No se puede solicitar otro sello por el mismo turno.",
        409,
      );
    }
    if (appt.status === "CANCELLED") {
      throw new AppError("El turno seleccionado está cancelado.", 409);
    }
    if (appt.status === "NO_SHOW") {
      throw new AppError(
        "El turno seleccionado fue marcado como ausente por la barbería.",
        409,
      );
    }
    if (appt.status !== "PENDING") {
      throw new AppError("El turno seleccionado no está pendiente.", 409);
    }
    if (appt.serviceRequest) {
      throw new AppError(
        appt.serviceRequest.status === "PENDING"
          ? isGuestAppointment
            ? "Este turno ya tiene una solicitud de sello pendiente."
            : "Ya tenés una solicitud de sello pendiente para este turno."
          : "Este turno ya tiene una solicitud de sello asociada y no se puede volver a solicitar.",
        409,
      );
    }

    // Si la barbería ya registró un corte pago de este servicio hoy (por ejemplo
    // un corte manual), no se puede volver a acreditar la misma atención por QR.
    const today = argentinaDayRange();
    const duplicateVisit = await tx.visit.findFirst({
      where: {
        tenantId: input.tenantId,
        customerId: customer.id,
        serviceId: appt.serviceId,
        isFree: false,
        date: { gte: today.start, lt: today.end },
      },
      select: { id: true },
    });
    if (duplicateVisit) {
      throw new AppError(
        "Ya tenés registrado hoy un corte de este servicio. No podés solicitar otro sello por la misma atención.",
        409,
      );
    }

    const barberName = appt.barber?.user
      ? `${appt.barber.user.name} ${appt.barber.user.lastName}`.trim()
      : null;
    const price = toNumber(appt.price);
    const guestName = isGuestAppointment
      ? `${appt.guestName ?? ""} ${appt.guestLastName ?? ""}`.trim() || null
      : null;

    return {
      receipt: {
        tenantName: tenant.name,
        type: "WITH_APPOINTMENT",
        appointmentId: appt.id,
        appointmentCode: shortCode(appt.id),
        customerName: customer.name,
        customerLastName: customer.lastName,
        dni: customer.dni,
        guestName,
        serviceId: appt.serviceId,
        serviceName: appt.service.name,
        barberId: appt.barberId,
        barberName,
        dateTime: appt.startsAt.toISOString(),
        price,
        discount: 0,
        total: price,
        attentionLabel: "Tenía turno agendado",
        notes: appt.notes,
      },
      appointmentId: appt.id,
      dedupeKey: null,
      serviceId: appt.serviceId,
      barberId: appt.barberId,
      price: appt.price,
      serviceName: appt.service.name,
      serviceDate: appt.startsAt,
      notes: null,
    };
  }

  // WALK_IN
  if (!input.serviceId) {
    throw new AppError("Seleccioná el servicio que te realizaste.", 400);
  }
  if (!input.barberId) {
    throw new AppError("Seleccioná el barbero que te atendió.", 400);
  }
  const service = await tx.service.findFirst({
    where: { id: input.serviceId, tenantId: input.tenantId, active: true },
  });
  if (!service) throw new AppError("Servicio no disponible.", 404);

  const barber = await tx.barber.findFirst({
    where: { id: input.barberId, tenantId: input.tenantId },
    include: { user: { select: { name: true, lastName: true } } },
  });
  if (!barber) throw new AppError("Barbero no disponible.", 404);

  const dedupeKey = `walkin:${input.tenantId}:${customer.id}:${service.id}`;
  const pendingSame = await tx.serviceRequest.findUnique({
    where: { dedupeKey },
    select: { id: true, status: true },
  });
  if (pendingSame && pendingSame.status === "PENDING") {
    throw new AppError(
      "Ya tenés una solicitud de sello pendiente para este servicio. Esperá a que tu barbero la confirme o rechace.",
      409,
    );
  }

  const today = argentinaDayRange();
  const duplicateVisit = await tx.visit.findFirst({
    where: {
      tenantId: input.tenantId,
      customerId: customer.id,
      serviceId: service.id,
      isFree: false,
      date: { gte: today.start, lt: today.end },
    },
    select: { id: true },
  });
  if (duplicateVisit) {
    throw new AppError(
      "Ya tenés registrado hoy un corte de este servicio. No podés solicitar otro sello por la misma atención.",
      409,
    );
  }

  const now = new Date();
  const price = toNumber(service.price);
  const barberName = barber.user
    ? `${barber.user.name} ${barber.user.lastName}`.trim()
    : null;

  return {
    receipt: {
      tenantName: tenant.name,
      type: "WALK_IN",
      appointmentId: null,
      appointmentCode: null,
      customerName: customer.name,
      customerLastName: customer.lastName,
      dni: customer.dni,
      guestName: null,
      serviceId: service.id,
      serviceName: service.name,
      barberId: barber.id,
      barberName,
      dateTime: now.toISOString(),
      price,
      discount: 0,
      total: price,
      attentionLabel: WALK_IN_LABEL,
      notes: WALK_IN_LABEL,
    },
    appointmentId: null,
    dedupeKey,
    serviceId: service.id,
    barberId: barber.id,
    price: service.price,
    serviceName: service.name,
    serviceDate: now,
    notes: WALK_IN_LABEL,
  };
}

/** Comprobante (vista previa): todos los datos se calculan en el servidor. */
export async function getStampReceipt(
  input: StampRequestInputData,
): Promise<StampReceipt> {
  return prisma.$transaction(
    async (tx) => (await resolveContext(tx, input)).receipt,
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

/**
 * Crea una solicitud de acreditación PENDIENTE (nunca acredita el sello).
 * En una transacción serializable con constraints únicos:
 * - un turno no puede tener más de una solicitud (appointmentId @unique)
 * - un cliente no puede tener dos solicitudes pendientes del mismo servicio walk-in (dedupeKey @unique)
 */
export async function createStampRequest(
  input: StampRequestInputData,
): Promise<{ requestId: string; receipt: StampReceipt }> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const ctx = await resolveContext(tx, input);
        const req = await tx.serviceRequest.create({
          data: {
            tenantId: input.tenantId,
            customerId: input.customerId,
            serviceId: ctx.serviceId,
            barberId: ctx.barberId,
            appointmentId: ctx.appointmentId,
            type: input.type,
            status: "PENDING",
            serviceNameSnapshot: ctx.serviceName,
            priceSnapshot: ctx.price,
            serviceDate: ctx.serviceDate,
            notes: ctx.notes,
            dedupeKey: ctx.dedupeKey,
          },
        });
        return { requestId: req.id, receipt: ctx.receipt };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (isUniqueError(e) || isConflictError(e)) {
      throw new AppError(
        "Ya existe una solicitud para ese turno o servicio. Actualizá la página e intentá nuevamente.",
        409,
      );
    }
    throw e;
  }
}
