"use server";

import {
  requireTenantActionUser,
  getBarberIdForUser,
  assertTenantModule,
} from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  confirmServiceRequest,
  rejectServiceRequest,
} from "@/lib/services/cuts";
import { logAudit } from "@/lib/services/audit";
import { rejectServiceRequestSchema } from "@/lib/validations";

/** Confirma el servicio y acredita exactamente un sello (solo panel). */
export async function confirmServiceRequestAction(input: {
  id: string;
}): Promise<ActionResult<{ rewardCreated: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "FIDELIZACION");
    const ownBarberId = await getBarberIdForUser(user);
    const result = await confirmServiceRequest({
      tenantId: user.tenantId!,
      requestId: input.id,
      userId: user.id,
      barberId: ownBarberId ?? undefined,
      barberScopeId: ownBarberId ?? undefined,
    });
    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "servicerequest.confirm",
      entity: "ServiceRequest",
      entityId: result.requestId,
      detail: {
        visitId: result.visit.id,
        customerId: result.customerId,
        appointmentId: result.appointmentId,
        type: result.type,
        serviceName: result.serviceName,
        isGuestAppointment: result.isGuestAppointment,
        linkedGuestName: result.linkedGuestName,
      },
    });
    return { rewardCreated: result.reward != null };
  });
}

/** Rechaza una solicitud pendiente (no acredita sello ni visita). */
export async function rejectServiceRequestAction(input: {
  id: string;
  reason?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "FIDELIZACION");
    const parsed = rejectServiceRequestSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const ownBarberId = await getBarberIdForUser(user);
    const result = await rejectServiceRequest({
      tenantId: user.tenantId!,
      requestId: parsed.data.id,
      userId: user.id,
      reason: parsed.data.reason,
      barberScopeId: ownBarberId ?? undefined,
    });
    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "servicerequest.reject",
      entity: "ServiceRequest",
      entityId: parsed.data.id,
      detail: {
        customerId: result.customerId,
        appointmentId: result.appointmentId,
        type: result.type,
        reason: result.rejectionReason,
        unlinkedGuestAppointment: result.unlinkedGuestAppointment,
      },
    });
    return {};
  });
}
