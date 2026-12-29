"use server";

import {
  requireTenantActionUser,
  getBarberIdForUser,
  assertTenantModule,
} from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { hasModule } from "@/lib/modules";
import {
  registerManualCut,
  redeemReward,
  logCutAudit,
} from "@/lib/services/cuts";
import { resolveOrCreateCustomerByDni } from "@/lib/services/customers";
import { walkInCutSchema, type WalkInCutInput } from "@/lib/validations";

export async function registerManualCutAction(input: {
  customerId: string;
  serviceId?: string;
  barberId?: string;
  price: number;
  notes?: string;
  isFree?: boolean;
}): Promise<ActionResult<{ rewardCreated: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    // Un barbero registra sus propios cortes; el admin puede asignar a cualquiera.
    const ownBarberId = await getBarberIdForUser(user);
    const barberId = ownBarberId ?? input.barberId;

    const result = await registerManualCut({
      tenantId: user.tenantId!,
      customerId: input.customerId,
      serviceId: input.serviceId,
      barberId,
      price: input.price,
      notes: input.notes,
      userId: user.id,
      isFree: input.isFree,
    });
    await logCutAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "visit.create",
      entityId: result.visit.id,
    });
    return { rewardCreated: result.reward != null };
  });
}

/**
 * Registra un corte/servicio no agendado (por orden de llegada).
 * Si no se elige un cliente existente, lo busca/crea por DNI en la barbería.
 * El precio se toma del servicio si no se indica uno válido.
 */
export async function registerWalkInCutAction(
  input: WalkInCutInput,
): Promise<ActionResult<{ rewardCreated: boolean; visitId: string }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const tenant = user.tenant!;
    if (!hasModule(tenant.modules, "AGENDA") && !hasModule(tenant.modules, "CLIENTES")) {
      throw new AppError(
        "Los módulos de Agenda y Clientes están deshabilitados para esta barbería.",
        403,
      );
    }
    const parsed = walkInCutSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const service = await prisma.service.findFirst({
      where: { id: d.serviceId, tenantId: tenant.id, active: true },
    });
    if (!service) throw new AppError("Servicio no disponible.", 404);

    const ownBarberId = await getBarberIdForUser(user);
    const barberId = ownBarberId ?? (d.barberId || undefined);
    if (barberId) {
      const barber = await prisma.barber.findFirst({
        where: { id: barberId, tenantId: tenant.id },
        select: { id: true },
      });
      if (!barber) throw new AppError("Barbero no encontrado.", 404);
    }

    let customerId = d.customerId;
    if (customerId) {
      const customer = await prisma.customer.findFirst({
        where: { id: customerId, tenantId: tenant.id },
        select: { id: true },
      });
      if (!customer) throw new AppError("Cliente no encontrado.", 404);
    } else {
      const customer = await resolveOrCreateCustomerByDni({
        tenantId: tenant.id,
        name: d.name,
        lastName: d.lastName,
        dni: d.dni ?? "",
        whatsapp: d.whatsapp || null,
      });
      customerId = customer.id;
    }

    const price = d.price != null ? d.price : Number(service.price);
    const result = await registerManualCut({
      tenantId: tenant.id,
      customerId,
      serviceId: service.id,
      barberId,
      price,
      notes: d.notes || "Atención por orden de llegada — Sin turno previo.",
      userId: user.id,
    });
    await logCutAudit({
      tenantId: tenant.id,
      userId: user.id,
      action: "visit.create_walkin",
      entityId: result.visit.id,
    });
    return { rewardCreated: result.reward != null, visitId: result.visit.id };
  });
}

export async function redeemRewardAction(input: {
  rewardId: string;
  serviceId?: string;
  barberId?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "FIDELIZACION");
    const ownBarberId = await getBarberIdForUser(user);
    const barberId = ownBarberId ?? input.barberId;

    const result = await redeemReward({
      tenantId: user.tenantId!,
      rewardId: input.rewardId,
      userId: user.id,
      serviceId: input.serviceId,
      barberId,
    });
    await logCutAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "reward.redeem",
      entityId: result.visit.id,
    });
    return {};
  });
}
