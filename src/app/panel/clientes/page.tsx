import { Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantModule } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { getTenantSettings } from "@/lib/services/settings";
import { CustomersClient } from "./customers-client";

export default async function CustomersPage() {
  const { tenant } = await requireTenantModule("CLIENTES");
  const settings = await getTenantSettings(tenant.id);

  const customers = await prisma.customer.findMany({
    where: { tenantId: tenant.id },
    orderBy: { lastName: "asc" },
    take: 1000,
    include: { loyaltyCard: true },
  });

  const rows = customers.map((c) => ({
    id: c.id,
    name: c.name,
    lastName: c.lastName,
    dni: c.dni,
    whatsapp: c.whatsapp,
    createdAt: c.createdAt.toISOString(),
    stampsCurrent: c.loyaltyCard?.stampsCurrent ?? 0,
    rewardsAvailable: c.loyaltyCard?.rewardsAvailable ?? 0,
    totalStamps: c.loyaltyCard?.totalStamps ?? 0,
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Clientes"
        description="Gestioná la cartera de clientes de tu barbería."
        icon={Users}
      />
      <CustomersClient customers={rows} stampsPerReward={settings.stampsPerReward} />
    </div>
  );
}
