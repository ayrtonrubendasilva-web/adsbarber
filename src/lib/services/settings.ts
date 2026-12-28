import { prisma } from "@/lib/prisma";

export const DEFAULT_SETTINGS = {
  theme: "dark",
  accentColor: "#d9a441",
  slotDurationMin: 30,
  slotGapMin: 0,
  minAdvanceHours: 2,
  maxAdvanceDays: 60,
  autoConfirmPublic: false,
  stampsPerReward: 5,
};

export type TenantSettingsData = typeof DEFAULT_SETTINGS & { tenantId: string };

/** Devuelve la configuración de la barbería con valores por defecto. */
export async function getTenantSettings(
  tenantId: string,
): Promise<TenantSettingsData> {
  const settings = await prisma.tenantSettings.findUnique({
    where: { tenantId },
  });
  return { ...DEFAULT_SETTINGS, ...(settings ?? {}), tenantId };
}

/** Garantiza que exista el registro de configuración de una barbería. */
export async function ensureTenantSettings(tenantId: string) {
  return prisma.tenantSettings.upsert({
    where: { tenantId },
    update: {},
    create: { tenantId },
  });
}
