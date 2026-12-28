"use server";

import { requireTenantActionUser } from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  createAppointment,
  rescheduleAppointment,
  setAppointmentStatus,
} from "@/lib/services/booking";
import { completeAppointment } from "@/lib/services/cuts";
import { appointmentCreateSchema, type AppointmentCreateInput } from "@/lib/validations";
import { parseDateKey } from "@/lib/utils";
import type { AppointmentStatus } from "@prisma/client";

export async function createAppointmentAction(
  input: AppointmentCreateInput,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const parsed = appointmentCreateSchema.safeParse(input);
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "Datos inválidos");
    const d = parsed.data;

    const [h, m] = d.time.split(":").map(Number);
    const startsAt = parseDateKey(d.date);
    startsAt.setHours(h, m, 0, 0);

    await createAppointment({
      tenantId: user.tenantId!,
      customerId: d.customerId,
      serviceId: d.serviceId,
      barberId: d.barberId,
      startsAt,
      source: "MANUAL",
      notes: d.notes,
      userId: user.id,
    });
    return {};
  });
}

export async function rescheduleAppointmentAction(input: {
  id: string;
  date?: string;
  time?: string;
  serviceId?: string;
  barberId?: string;
  notes?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    let startsAt: Date | undefined;
    if (input.date && input.time) {
      const [h, m] = input.time.split(":").map(Number);
      startsAt = parseDateKey(input.date);
      startsAt.setHours(h, m, 0, 0);
    }
    await rescheduleAppointment({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      startsAt,
      serviceId: input.serviceId,
      barberId: input.barberId,
      notes: input.notes,
      userId: user.id,
    });
    return {};
  });
}

export async function setAppointmentStatusAction(input: {
  id: string;
  status: AppointmentStatus;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    await setAppointmentStatus({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      status: input.status,
      userId: user.id,
    });
    return {};
  });
}

export async function completeAppointmentAction(input: {
  id: string;
  serviceId?: string;
  price?: number;
}): Promise<ActionResult<{ rewardCreated: boolean }>> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const result = await completeAppointment({
      tenantId: user.tenantId!,
      appointmentId: input.id,
      userId: user.id,
      serviceId: input.serviceId,
      price: input.price,
    });
    return { rewardCreated: result.reward != null };
  });
}
