"use server";

import { z } from "zod";
import {
  assertTenantModule,
  requireTenantActionUser,
} from "@/lib/access";
import { AppError, run, type ActionResult } from "@/lib/errors";
import {
  getOrCreateVapidKeys,
  removePushSubscription,
  savePushSubscription,
} from "@/lib/services/notifications";

const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url("Endpoint inválido.")
    .max(2000)
    .refine((value) => value.startsWith("https://"), "Endpoint inválido."),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(4).max(200),
  }),
  userAgent: z.string().max(300).optional(),
});

/** Devuelve la clave pública VAPID para suscribir este dispositivo. */
export async function getPushSetupAction(): Promise<
  ActionResult<{ publicKey: string }>
> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    const keys = await getOrCreateVapidKeys();
    return { publicKey: keys.publicKey };
  });
}

/** Registra o actualiza la suscripción push del dispositivo actual. */
export async function subscribePushAction(input: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    assertTenantModule(user.tenant!, "AGENDA");
    const parsed = pushSubscriptionSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Suscripción inválida.",
        400,
      );
    }
    await savePushSubscription({
      userId: user.id,
      tenantId: user.tenantId!,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: parsed.data.userAgent ?? null,
    });
    return {};
  });
}

/** Da de baja la suscripción push de este dispositivo. */
export async function unsubscribePushAction(input: {
  endpoint: string;
}): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTenantActionUser();
    const endpoint = typeof input?.endpoint === "string" ? input.endpoint : "";
    if (!endpoint) throw new AppError("Suscripción inválida.", 400);
    await removePushSubscription({ userId: user.id, endpoint });
    return {};
  });
}
