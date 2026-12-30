import { notFound } from "next/navigation";
import { Building2, Users, CalendarDays, Scissors, UserCog } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader, StatCard } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  TENANT_STATUS_LABELS,
  MODALITY_LABELS,
} from "@/lib/constants";
import { EditBarbershopForm } from "./edit-form";
import { ModalitySwitch } from "./modality-switch";
import { ModulesSwitch } from "./modules-switch";

export default async function BarbershopDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tenant = await prisma.tenant.findUnique({
    where: { id },
    include: {
      adminUser: true,
      barbers: { include: { user: true } },
    },
  });
  if (!tenant) notFound();

  const [customers, appointments, visits] = await Promise.all([
    prisma.customer.count({ where: { tenantId: id } }),
    prisma.appointment.count({ where: { tenantId: id } }),
    prisma.visit.count({ where: { tenantId: id } }),
  ]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={tenant.name}
        description={`/b/${tenant.slug}`}
        icon={Building2}
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge
              variant={tenant.status === "ACTIVE" ? "success" : "destructive"}
            >
              {TENANT_STATUS_LABELS[tenant.status]}
            </Badge>
            <Badge variant="outline">{MODALITY_LABELS[tenant.modality]}</Badge>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Clientes" value={customers} icon={Users} />
        <StatCard label="Barberos" value={tenant.barbers.length} icon={UserCog} />
        <StatCard label="Turnos" value={appointments} icon={CalendarDays} />
        <StatCard label="Cortes" value={visits} icon={Scissors} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <EditBarbershopForm
          id={tenant.id}
          name={tenant.name}
          slug={tenant.slug}
          phone={tenant.phone ?? ""}
          whatsapp={tenant.whatsapp ?? ""}
          address={tenant.address ?? ""}
        />

        <div className="space-y-6">
          <ModulesSwitch id={tenant.id} modules={tenant.modules} />

          <ModalitySwitch
            id={tenant.id}
            modality={tenant.modality}
            barbers={tenant.barbers.map((b) => ({
              id: b.id,
              name: `${b.user?.name ?? "—"} ${b.user?.lastName ?? ""}`.trim(),
              email: b.user?.email ?? null,
              isPrimary: b.isPrimary,
              active: b.active,
            }))}
          />

          <Card>
            <CardHeader>
              <CardTitle>Administrador</CardTitle>
            </CardHeader>
            <CardContent>
              {tenant.adminUser ? (
                <div className="space-y-1 text-sm">
                  <div className="break-words font-medium">
                    {tenant.adminUser.name} {tenant.adminUser.lastName}
                  </div>
                  <div className="break-all text-muted-foreground">
                    {tenant.adminUser.email}
                  </div>
                  {tenant.adminUser.phone && (
                    <div className="text-muted-foreground">
                      {tenant.adminUser.phone}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Sin administrador asignado.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
