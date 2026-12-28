import { Settings } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantUser } from "@/lib/access";
import { getTenantSettings } from "@/lib/services/settings";
import { PageHeader } from "@/components/page-header";
import { SettingsClient } from "./settings-client";

export default async function ConfigPage() {
  const { tenant } = await requireTenantUser();
  const settings = await getTenantSettings(tenant.id);

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const fidelityUrl = `${base}/b/${tenant.slug}/fidelizacion`;
  const bookingUrl = `${base}/b/${tenant.slug}/turnos`;

  const [workingHours, blocks, barbers] = await Promise.all([
    prisma.workingHours.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ dayOfWeek: "asc" }],
    }),
    prisma.scheduleBlock.findMany({
      where: { tenantId: tenant.id, date: { gte: new Date().toISOString().slice(0, 10) } },
      orderBy: { date: "asc" },
    }),
    prisma.barber.findMany({
      where: { tenantId: tenant.id },
      include: { user: { select: { name: true, lastName: true } } },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    }),
  ]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Configuración"
        description="Identidad, apariencia y agenda de tu barbería."
        icon={Settings}
      />
      <SettingsClient
        tenant={{
          name: tenant.name,
          phone: tenant.phone ?? "",
          whatsapp: tenant.whatsapp ?? "",
          address: tenant.address ?? "",
          logoUrl: tenant.logoUrl,
        }}
        settings={settings}
        modality={tenant.modality}
        workingHours={workingHours}
        blocks={blocks.map((b) => ({
          id: b.id,
          type: b.type,
          date: b.date,
          startMinutes: b.startMinutes,
          endMinutes: b.endMinutes,
          reason: b.reason,
          barberId: b.barberId,
        }))}
        barbers={barbers.map((b) => ({
          id: b.id,
          name: b.user ? `${b.user.name} ${b.user.lastName}` : `Barbero`,
        }))}
        fidelityUrl={fidelityUrl}
        bookingUrl={bookingUrl}
      />
    </div>
  );
}
