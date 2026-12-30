import Link from "next/link";
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  Users,
  UserPlus,
  Scissors,
  Gift,
  UserCog,
  ArrowRight,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantUser } from "@/lib/access";
import { PageHeader, StatCard } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SimpleBar } from "@/components/charts";
import { APPOINTMENT_STATUS, APPOINTMENT_STATUS_BADGE } from "@/lib/constants";
import { hasModule } from "@/lib/modules";
import {
  appointmentCustomerName,
  formatCurrency,
  formatTime24,
  toDateKey,
} from "@/lib/utils";

const DAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export default async function PanelDashboard() {
  const { tenant } = await requireTenantUser();
  const tenantId = tenant.id;
  const showAgenda = hasModule(tenant.modules, "AGENDA");
  const showClientes = hasModule(tenant.modules, "CLIENTES");
  const showFidelizacion = hasModule(tenant.modules, "FIDELIZACION");

  const today = new Date();
  const startOfToday = new Date(today);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(today);
  endOfToday.setHours(23, 59, 59, 999);

  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const since7 = new Date(today);
  since7.setDate(since7.getDate() - 6);
  since7.setHours(0, 0, 0, 0);

  const [
    todayAppointments,
    pendingToday,
    completedToday,
    cancelledToday,
    totalCustomers,
    newCustomers,
    visitsToday,
    visitsMonth,
    rewardsAvailable,
    rewardsRedeemed,
    activeBarbers,
    upcoming,
    recentAppointments,
    monthIncome,
    monthlyServices,
  ] = await Promise.all([
    prisma.appointment.count({
      where: { tenantId, startsAt: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.appointment.count({
      where: { tenantId, status: "PENDING", startsAt: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.appointment.count({
      where: { tenantId, status: "COMPLETED", startsAt: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.appointment.count({
      where: { tenantId, status: "CANCELLED", startsAt: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.customer.count({ where: { tenantId } }),
    prisma.customer.count({ where: { tenantId, createdAt: { gte: startOfMonth } } }),
    prisma.visit.count({
      where: { tenantId, date: { gte: startOfToday, lt: endOfToday } },
    }),
    prisma.visit.count({ where: { tenantId, date: { gte: startOfMonth } } }),
    prisma.reward.count({ where: { tenantId, status: "AVAILABLE" } }),
    prisma.reward.count({ where: { tenantId, status: "REDEEMED" } }),
    prisma.barber.count({ where: { tenantId, active: true } }),
    prisma.appointment.findMany({
      where: { tenantId, startsAt: { gte: today }, status: "PENDING" },
      orderBy: { startsAt: "asc" },
      take: 5,
      include: { customer: true, service: true, barber: { include: { user: true } } },
    }),
    prisma.appointment.findMany({
      where: { tenantId, startsAt: { gte: since7 } },
      select: { startsAt: true },
    }),
    prisma.visit.aggregate({
      where: { tenantId, date: { gte: startOfMonth }, isFree: false },
      _sum: { price: true },
    }),
    prisma.visit.findMany({
      where: { tenantId, date: { gte: startOfMonth } },
      select: { serviceNameSnapshot: true },
    }),
  ]);

  // Serie de actividad diaria (últimos 7 días)
  const countByDay = new Map<string, number>();
  for (const a of recentAppointments) {
    const k = toDateKey(a.startsAt);
    countByDay.set(k, (countByDay.get(k) ?? 0) + 1);
  }
  const activitySeries: Array<{ x: string; y: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const k = toDateKey(d);
    activitySeries.push({ x: DAY_SHORT[d.getDay()], y: countByDay.get(k) ?? 0 });
  }

  // Servicios más solicitados del mes
  const serviceCount = new Map<string, number>();
  for (const v of monthlyServices) {
    const name = v.serviceNameSnapshot ?? "Otro";
    serviceCount.set(name, (serviceCount.get(name) ?? 0) + 1);
  }
  const topServices = [...serviceCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={`Hola, ${tenant.name}`}
        description="Resumen del negocio."
        icon={CalendarDays}
        actions={
          showAgenda ? (
            <Button asChild>
              <Link href="/panel/agenda">Ver agenda</Link>
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {showAgenda && (
          <>
            <StatCard label="Turnos de hoy" value={todayAppointments} icon={Clock} accent />
            <StatCard label="Pendientes de hoy" value={pendingToday} icon={CalendarDays} />
            <StatCard label="Finalizados hoy" value={completedToday} icon={CheckCircle2} />
            <StatCard label="Cancelados hoy" value={cancelledToday} icon={XCircle} />
          </>
        )}
        {showClientes && (
          <StatCard label="Clientes" value={totalCustomers} icon={Users} hint={`${newCustomers} nuevos este mes`} />
        )}
        <StatCard label="Cortes hoy" value={visitsToday} icon={Scissors} hint={`${visitsMonth} en el mes`} />
        {showFidelizacion && (
          <StatCard label="Premios disponibles" value={rewardsAvailable} icon={Gift} hint={`${rewardsRedeemed} canjeados`} />
        )}
        <StatCard label="Barberos activos" value={activeBarbers} icon={UserCog} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Actividad diaria (últimos 7 días)</CardTitle>
          </CardHeader>
          <CardContent>
            <SimpleBar data={activitySeries} xKey="x" yKey="y" height={240} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ingresos del mes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">
              {formatCurrency(monthIncome._sum.price)}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Solo cortes pagos (sin premios).
            </p>
            {topServices.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Más solicitados
                </p>
                {topServices.map(([name, count]) => (
                  <div key={name} className="flex items-center justify-between text-sm">
                    <span className="truncate">{name}</span>
                    <span className="font-medium">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {showAgenda && (
        <Card className="mt-6">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Próximos turnos</CardTitle>
            <Link href="/panel/agenda" className="flex items-center gap-1 text-sm text-primary hover:underline">
              Ver agenda <ArrowRight className="h-4 w-4" />
            </Link>
          </CardHeader>
          <CardContent>
            {upcoming.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No hay turnos próximos.
              </p>
            ) : (
              <div className="divide-y">
                {upcoming.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 py-3 sm:gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-muted text-xs">
                        <span className="font-bold">{new Date(a.startsAt).getDate()}</span>
                        <span className="text-[10px] uppercase">{DAY_SHORT[new Date(a.startsAt).getDay()]}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {appointmentCustomerName(a)}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {formatTime24(a.startsAt)} · {a.service.name} ·{" "}
                          {a.barber?.user?.name ?? "Barbero"}
                        </div>
                      </div>
                    </div>
                    <Badge
                      variant={APPOINTMENT_STATUS_BADGE[a.status]}
                      className="shrink-0"
                    >
                      {APPOINTMENT_STATUS[a.status]}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
