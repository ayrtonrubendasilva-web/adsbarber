"use server";

import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  identitySettingsSchema,
  agendaSettingsSchema,
  loyaltySettingsSchema,
  workingHoursSchema,
  scheduleBlockSchema,
  type WorkingHoursInput,
  type ScheduleBlockInput,
} from "@/lib/validations";
import { ensureTenantSettings } from "@/lib/services/settings";
import { logAudit } from "@/lib/services/audit";

// ── Identidad ────────────────────────────────────────────────

export async function updateIdentityAction(input: {
  name: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = identitySettingsSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    await prisma.tenant.update({
      where: { id: user.tenantId! },
      data: {
        name: d.name,
        phone: d.phone || null,
        whatsapp: d.whatsapp || null,
        address: d.address || null,
      },
    });
    await logAudit({
      tenantId: user.tenantId!,
      userId: user.id,
      action: "tenant.update_identity",
      entity: "Tenant",
      entityId: user.tenantId!,
    });
    return {};
  });
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

export async function updateLogoAction(dataUrl: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    if (!dataUrl.startsWith("data:image/"))
      throw new AppError("Formato de imagen inválido.");
    if (dataUrl.length > MAX_LOGO_BYTES)
      throw new AppError("La imagen es demasiado grande (máx 2 MB).");

    await prisma.tenant.update({
      where: { id: user.tenantId! },
      data: { logoUrl: dataUrl },
    });
    return {};
  });
}

export async function removeLogoAction(): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    await prisma.tenant.update({
      where: { id: user.tenantId! },
      data: { logoUrl: null },
    });
    return {};
  });
}

// ── Apariencia ───────────────────────────────────────────────

export async function updateAppearanceAction(input: {
  theme: "dark" | "light";
  accentColor: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);

    await ensureTenantSettings(user.tenantId!);
    await prisma.tenantSettings.update({
      where: { tenantId: user.tenantId! },
      data: { theme: input.theme, accentColor: input.accentColor },
    });

    const store = await cookies();
    store.set("ads_theme", input.theme, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });

    return {};
  });
}

// ── Agenda ───────────────────────────────────────────────────

export async function updateAgendaAction(input: {
  slotDurationMin: number;
  slotGapMin: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  autoConfirmPublic: boolean;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = agendaSettingsSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    await ensureTenantSettings(user.tenantId!);
    await prisma.tenantSettings.update({
      where: { tenantId: user.tenantId! },
      data: {
        slotDurationMin: d.slotDurationMin,
        slotGapMin: d.slotGapMin,
        minAdvanceHours: d.minAdvanceHours,
        maxAdvanceDays: d.maxAdvanceDays,
        autoConfirmPublic: d.autoConfirmPublic,
      },
    });
    return {};
  });
}

export async function updateLoyaltyAction(input: {
  stampsPerReward: number;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = loyaltySettingsSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");

    await ensureTenantSettings(user.tenantId!);
    await prisma.tenantSettings.update({
      where: { tenantId: user.tenantId! },
      data: { stampsPerReward: parsed.data.stampsPerReward },
    });
    return {};
  });
}

// ── Horarios ─────────────────────────────────────────────────

export async function saveWorkingHours(
  input: WorkingHoursInput,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = workingHoursSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;
    const tenantId = user.tenantId!;

    if (d.closeMinutes <= d.openMinutes)
      throw new AppError("La hora de cierre debe ser posterior a la apertura.");

    const barberId = d.barberId ?? null;

    const existing = d.id
      ? await prisma.workingHours.findFirst({
          where: { id: d.id, tenantId },
        })
      : await prisma.workingHours.findFirst({
          where: { tenantId, barberId, dayOfWeek: d.dayOfWeek },
        });

    if (existing) {
      await prisma.workingHours.update({
        where: { id: existing.id },
        data: {
          openMinutes: d.openMinutes,
          closeMinutes: d.closeMinutes,
          breakStartMinutes: d.breakStartMinutes ?? null,
          breakEndMinutes: d.breakEndMinutes ?? null,
        },
      });
    } else {
      await prisma.workingHours.create({
        data: {
          tenantId,
          barberId,
          dayOfWeek: d.dayOfWeek,
          openMinutes: d.openMinutes,
          closeMinutes: d.closeMinutes,
          breakStartMinutes: d.breakStartMinutes ?? null,
          breakEndMinutes: d.breakEndMinutes ?? null,
        },
      });
    }
    return {};
  });
}

export async function deleteWorkingHours(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    await prisma.workingHours.deleteMany({
      where: { id, tenantId: user.tenantId! },
    });
    return {};
  });
}

// ── Bloqueos / feriados / vacaciones ─────────────────────────

export async function createScheduleBlock(
  input: ScheduleBlockInput,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    const parsed = scheduleBlockSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    await prisma.scheduleBlock.create({
      data: {
        tenantId: user.tenantId!,
        barberId: d.barberId ?? null,
        type: d.type,
        date: d.date,
        startMinutes: d.type === "BLOCK" ? d.startMinutes ?? null : null,
        endMinutes: d.type === "BLOCK" ? d.endMinutes ?? null : null,
        reason: d.reason || null,
      },
    });
    return {};
  });
}

export async function deleteScheduleBlock(id: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    if (user.role !== "ADMIN") throw new AppError("No autorizado.", 403);
    await prisma.scheduleBlock.deleteMany({
      where: { id, tenantId: user.tenantId! },
    });
    return {};
  });
}
