"use server";

import { prisma } from "@/lib/prisma";
import { requireTenantActionUser, getBarberIdForUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { confirmServiceRequest } from "@/lib/services/cuts";
import { logAudit } from "@/lib/services/audit";

export async function confirmServiceRequestAction(input: {
  id: string;
  price?: number;
}): Promise<ActionResult<{ rewardCreated: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const ownBarberId = await getBarberIdForUser(user);
    const result = await confirmServiceRequest({
      tenantId: user.tenantId!,
      requestId: input.id,
      userId: user.id,
      price: input.price,
      barberId: ownBarberId ?? undefined,
    });
    return { rewardCreated: result.reward != null };
  });
}

export async function cancelServiceRequestAction(
  id: string,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const req = await prisma.serviceRequest.findFirst({
      where: { id, tenantId: user.tenantId! },
    });
    if (!req) throw new AppError("Solicitud no encontrada.", 404);

    await prisma.serviceRequest.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "servicerequest.cancel",
      entity: "ServiceRequest",
      entityId: id,
    });
    return {};
  });
}
