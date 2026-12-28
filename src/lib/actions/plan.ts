"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import { logAudit } from "@/lib/services/audit";

const planSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  description: z.string().trim().max(300).optional(),
  monthlyFee: z.coerce.number().min(0),
  userLimit: z.coerce.number().int().min(1),
  features: z.string().trim().max(500).optional(),
});

export async function savePlan(input: {
  id?: string;
  name: string;
  description?: string;
  monthlyFee: number;
  userLimit: number;
  features?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor || actor.role !== "SUPERADMIN")
      throw new AppError("No autorizado.", 403);
    const parsed = planSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const features = (d.features ?? "")
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);

    if (d.id) {
      const dup = await prisma.plan.findFirst({
        where: { name: d.name, id: { not: d.id } },
      });
      if (dup) throw new AppError("Ya existe un plan con ese nombre.");
      await prisma.plan.update({
        where: { id: d.id },
        data: {
          name: d.name,
          description: d.description || null,
          monthlyFee: d.monthlyFee,
          userLimit: d.userLimit,
          features,
        },
      });
    } else {
      const dup = await prisma.plan.findUnique({ where: { name: d.name } });
      if (dup) throw new AppError("Ya existe un plan con ese nombre.");
      await prisma.plan.create({
        data: {
          name: d.name,
          description: d.description || null,
          monthlyFee: d.monthlyFee,
          userLimit: d.userLimit,
          features,
        },
      });
    }
    return {};
  });
}

export async function togglePlan(id: string): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor || actor.role !== "SUPERADMIN")
      throw new AppError("No autorizado.", 403);
    const plan = await prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new AppError("Plan no encontrado.", 404);
    await prisma.plan.update({ where: { id }, data: { active: !plan.active } });
    return {};
  });
}

export async function assignPlanToTenant(
  tenantId: string,
  planId: string,
): Promise<ActionResult> {
  return run(async () => {
    const actor = await getCurrentUser();
    if (!actor || actor.role !== "SUPERADMIN")
      throw new AppError("No autorizado.", 403);
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) throw new AppError("Plan no encontrado.", 404);

    const existing = await prisma.subscription.findFirst({ where: { tenantId } });
    if (existing) {
      await prisma.subscription.update({
        where: { id: existing.id },
        data: {
          planId: plan.id,
          planName: plan.name,
          monthlyFee: plan.monthlyFee,
          status: "ACTIVE",
        },
      });
    } else {
      await prisma.subscription.create({
        data: {
          tenantId,
          planId: plan.id,
          planName: plan.name,
          monthlyFee: plan.monthlyFee,
          status: "ACTIVE",
        },
      });
    }

    await logAudit({
      userId: actor.id,
      tenantId,
      action: "subscription.assign",
      entity: "Subscription",
      detail: { plan: plan.name },
    });
    return {};
  });
}
