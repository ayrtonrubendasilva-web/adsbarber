import Link from "next/link";
import {
  Building2,
  Store,
  Ban,
  Users,
  CalendarDays,
  Scissors,
  UserCog,
  Gift,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader, StatCard } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SimpleBar, SimpleArea } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { TENANT_STATUS_LABELS, MODALITY_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function monthSeries(rows: Array<{ month: Date; count: number }>) {
  const map = new Map<string, number>();
  for (const r of rows) {
    const d = new Date(r.month);
    map.set(`${d.getFullYear()}-${d.getMonth()}`, r.count);
  }
  const now = new Date();
  const out: Array<{ x: string; y: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      x: MONTHS[d.getMonth()],
      y: map.get(`${d.getFullYear()}-${d.getMonth()}`) ?? 0,
    });
  }
  return out;
}

export default async function SuperadminDashboard() {
  const [
    tenantsTotal,
    tenantsActive,
    tenantsSuspended,
    customers,
    appointments,
    visits,
    barbers,
    rewards,
    recentTenants,
    apptByMonth,
    tenantsByMonth,
  ] = await Promise.all([
    prisma.tenant.count(),
    prisma.tenant.count({ where: { status: "ACTIVE" } }),
    prisma.tenant.count({ where: { status: "SUSPENDED" } }),
    prisma.customer.count(),
    prisma.appointment.count(),
    prisma.visit.count(),
    prisma.barber.count(),
    prisma.reward.count(),
    prisma.tenant.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { adminUser: true },
    }),
    prisma.$queryRaw<Array<{ month: Date; count: number }>>`
      SELECT date_trunc('month', "createdAt") AS month, COUNT(*)::int AS count
      FROM "Appointment" GROUP BY 1 ORDER BY 1 DESC LIMIT 6
    `,
    prisma.$queryRaw<Array<{ month: Date; count: number }>>`
      SELECT date_trunc('month', "createdAt") AS month, COUNT(*)::int AS count
      FROM "Tenant" GROUP BY 1 ORDER BY 1 DESC LIMIT 6
    `,
  ]);

  const apptSeries = monthSeries(apptByMonth);
  const tenantSeries = monthSeries(tenantsByMonth);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Dashboard global"
        description="Resumen de toda la plataforma ADS BARBER."
        icon={Building2}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Barberías" value={tenantsTotal} icon={Building2} accent />
        <StatCard label="Activas" value={tenantsActive} icon={Store} hint={`${tenantsSuspended} suspendidas`} />
        <StatCard label="Clientes" value={customers} icon={Users} />
        <StatCard label="Turnos" value={appointments} icon={CalendarDays} />
        <StatCard label="Cortes confirmados" value={visits} icon={Scissors} />
        <StatCard label="Barberos" value={barbers} icon={UserCog} />
        <StatCard label="Recompensas otorgadas" value={rewards} icon={Gift} />
        <StatCard label="Suspendidas" value={tenantsSuspended} icon={Ban} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Actividad mensual (turnos)</CardTitle>
          </CardHeader>
          <CardContent>
            <SimpleBar data={apptSeries} xKey="x" yKey="y" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Crecimiento de la plataforma</CardTitle>
          </CardHeader>
          <CardContent>
            <SimpleArea data={tenantSeries} xKey="x" yKey="y" />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Nuevas barberías</CardTitle>
          <Link href="/superadmin/barberias" className="text-sm text-primary hover:underline">
            Ver todas
          </Link>
        </CardHeader>
        <CardContent>
          {recentTenants.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Todavía no hay barberías registradas.
            </p>
          ) : (
            <div className="divide-y">
              {recentTenants.map((t) => (
                <Link
                  key={t.id}
                  href={`/superadmin/barberias/${t.id}`}
                  className="flex flex-col gap-2 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{t.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {t.adminUser
                        ? `${t.adminUser.name} ${t.adminUser.lastName}`
                        : "Sin admin"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:gap-2">
                    <Badge variant="outline">{MODALITY_LABELS[t.modality]}</Badge>
                    <Badge
                      variant={t.status === "ACTIVE" ? "success" : "destructive"}
                    >
                      {TENANT_STATUS_LABELS[t.status]}
                    </Badge>
                    <span className="hidden text-xs text-muted-foreground sm:block">
                      {formatDate(t.createdAt)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
