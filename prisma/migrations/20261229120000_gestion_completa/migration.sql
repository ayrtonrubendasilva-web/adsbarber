-- Gestión completa: módulos por barbería, turnos simplificados, solicitudes de sello QR

-- 1. Simplificar estados de turnos: los estados eliminados pasan a Pendiente.
UPDATE "Appointment" SET "status" = 'PENDING' WHERE "status" IN ('CONFIRMED', 'IN_PROGRESS');

-- CreateEnum
CREATE TYPE "ServiceRequestType" AS ENUM ('WITH_APPOINTMENT', 'WALK_IN');

-- AlterEnum
BEGIN;
CREATE TYPE "AppointmentStatus_new" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED', 'NO_SHOW');
ALTER TABLE "public"."Appointment" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Appointment" ALTER COLUMN "status" TYPE "AppointmentStatus_new" USING ("status"::text::"AppointmentStatus_new");
ALTER TYPE "AppointmentStatus" RENAME TO "AppointmentStatus_old";
ALTER TYPE "AppointmentStatus_new" RENAME TO "AppointmentStatus";
DROP TYPE "public"."AppointmentStatus_old";
ALTER TABLE "Appointment" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- AlterEnum
ALTER TYPE "ServiceRequestStatus" ADD VALUE 'REJECTED';

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_customerId_fkey";

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "guestLastName" TEXT,
ADD COLUMN     "guestName" TEXT,
ALTER COLUMN "customerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ServiceRequest" ADD COLUMN     "appointmentId" TEXT,
ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "priceSnapshot" DECIMAL(10,2),
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "resolvedByUserId" TEXT,
ADD COLUMN     "serviceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "serviceNameSnapshot" TEXT,
ADD COLUMN     "type" "ServiceRequestType" NOT NULL DEFAULT 'WALK_IN',
ADD COLUMN     "visitId" TEXT;

-- Backfill de solicitudes existentes con datos del servicio (snapshot).
UPDATE "ServiceRequest" sr
SET "serviceNameSnapshot" = s."name",
    "priceSnapshot" = s."price",
    "serviceDate" = sr."createdAt",
    "resolvedAt" = COALESCE(sr."resolvedAt", sr."updatedAt")
FROM "Service" s
WHERE s."id" = sr."serviceId" AND sr."serviceNameSnapshot" IS NULL;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "modules" TEXT[] NOT NULL DEFAULT ARRAY['AGENDA', 'CLIENTES', 'FIDELIZACION', 'ESTADISTICAS']::TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyStamp_visitId_key" ON "LoyaltyStamp"("visitId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_appointmentId_key" ON "ServiceRequest"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_visitId_key" ON "ServiceRequest"("visitId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceRequest_dedupeKey_key" ON "ServiceRequest"("dedupeKey");

-- CreateIndex
CREATE INDEX "ServiceRequest_customerId_createdAt_idx" ON "ServiceRequest"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceRequest_barberId_idx" ON "ServiceRequest"("barberId");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_resolvedByUserId_fkey" FOREIGN KEY ("resolvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceRequest" ADD CONSTRAINT "ServiceRequest_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
