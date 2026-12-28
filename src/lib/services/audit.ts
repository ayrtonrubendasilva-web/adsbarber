import { prisma } from "@/lib/prisma";

export async function logAudit(input: {
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: Record<string, unknown>;
  ip?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: input.tenantId ?? null,
        userId: input.userId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        detail: (input.detail as object) ?? undefined,
        ip: input.ip ?? null,
      },
    });
  } catch {
    // la auditoría no debe bloquear la operación principal
  }
}
