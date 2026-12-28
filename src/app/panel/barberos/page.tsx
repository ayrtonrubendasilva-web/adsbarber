import { UserCog } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantUser } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { BarbersClient } from "./barbers-client";

export default async function BarbersPage() {
  const { tenant } = await requireTenantUser();

  const [barbers, services] = await Promise.all([
    prisma.barber.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      include: {
        user: { select: { name: true, lastName: true, email: true, phone: true, avatarUrl: true } },
        services: { include: { service: true } },
      },
    }),
    prisma.service.findMany({
      where: { tenantId: tenant.id },
      orderBy: { name: "asc" },
    }),
  ]);

  const barberRows = barbers.map((b) => ({
    id: b.id,
    userId: b.userId,
    name: b.user?.name ?? "",
    lastName: b.user?.lastName ?? "",
    email: b.user?.email ?? "",
    phone: b.user?.phone ?? null,
    dni: b.dni,
    active: b.active,
    isPrimary: b.isPrimary,
    hireDate: b.hireDate.toISOString(),
    serviceIds: b.services.map((s) => s.serviceId),
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Barberos"
        description={
          tenant.modality === "INDIVIDUAL"
            ? "Modalidad individual: un único barbero."
            : "Modalidad múltiple: gestioná tus barberos."
        }
        icon={UserCog}
      />
      <BarbersClient
        barbers={barberRows}
        services={services.map((s) => ({ id: s.id, name: s.name }))}
        modality={tenant.modality}
      />
    </div>
  );
}
