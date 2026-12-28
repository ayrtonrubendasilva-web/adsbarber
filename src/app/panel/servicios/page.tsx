import { Scissors } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantUser } from "@/lib/access";
import { toNumber } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ServicesClient } from "./services-client";

export default async function ServicesPage() {
  const { tenant } = await requireTenantUser();

  const services = await prisma.service.findMany({
    where: { tenantId: tenant.id },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { barbers: true } } },
  });

  const rows = services.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    price: toNumber(s.price),
    durationMin: s.durationMin,
    category: s.category,
    active: s.active,
    barberCount: s._count.barbers,
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Servicios"
        description="Catálogo de servicios y precios."
        icon={Scissors}
      />
      <ServicesClient services={rows} />
    </div>
  );
}
