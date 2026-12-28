"use server";

import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  registerManualCut,
  redeemReward,
  logCutAudit,
} from "@/lib/services/cuts";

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
    const result = await registerManualCut({
      tenantId: user.tenantId!,
      customerId: input.customerId,
      serviceId: input.serviceId,
      barberId: input.barberId,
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

export async function redeemRewardAction(input: {
  rewardId: string;
  serviceId?: string;
  barberId?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const result = await redeemReward({
      tenantId: user.tenantId!,
      rewardId: input.rewardId,
      userId: user.id,
      serviceId: input.serviceId,
      barberId: input.barberId,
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
