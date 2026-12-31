-- Permite registrar cortes de turnos sin ficha de cliente (invitados) para
-- que los ingresos y estadísticas no pierdan esas atenciones.

ALTER TABLE "Visit" DROP CONSTRAINT "Visit_customerId_fkey";
ALTER TABLE "Visit" ALTER COLUMN "customerId" DROP NOT NULL;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: turnos ya finalizados sin un corte asociado (por ejemplo, turnos
-- de invitados finalizados sin acreditar sello antes de esta corrección).
INSERT INTO "Visit" (
    "id",
    "tenantId",
    "customerId",
    "barberId",
    "serviceId",
    "appointmentId",
    "date",
    "price",
    "isFree",
    "serviceNameSnapshot",
    "createdByUserId",
    "createdAt"
)
SELECT
    'backfill_' || replace(gen_random_uuid()::text, '-', ''),
    a."tenantId",
    a."customerId",
    a."barberId",
    a."serviceId",
    a."id",
    a."updatedAt",
    a."price",
    false,
    s."name",
    NULL,
    a."updatedAt"
FROM "Appointment" a
JOIN "Service" s ON s."id" = a."serviceId"
LEFT JOIN "Visit" v ON v."appointmentId" = a."id"
WHERE a."status" = 'COMPLETED' AND v."id" IS NULL;
