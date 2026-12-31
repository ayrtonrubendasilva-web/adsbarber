import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdminModule } from "@/lib/access";
import { PageHeader, StatCard } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SimpleBar, SimpleArea } from "@/components/charts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, toDateKey, toNumber } from "@/lib/utils";
import { DAY_NAMES } from "@/lib/constants";
import { getMonthlyRevenue } from "@/lib/services/revenue";

const DAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { tenant } = await requireAdminModule("ESTADISTICAS");
  const sp = await searchParams;

  const now = new Date();
  const from = sp.from
    ? new Date(sp.from + "T00:00:00")
    : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = sp.to
    ? new Date(sp.to + "T00:00:00")
    : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const range = { gte: from, lte: to };

  const [appointments, visits, newCustomers, stamps, rewards, monthlyRevenue] =
    await Promise.all([
    prisma.appointment.findMany({
      where: { tenantId: tenant.id, startsAt: range },
      select: { startsAt: true, status: true },
    }),
    prisma.visit.findMany({
      where: { tenantId: tenant.id, date: range },
      include: { barber: { include: { user: true } }, customer: true },
    }),
    prisma.customer.count({ where: { tenantId: tenant.id, createdAt: range } }),
    prisma.loyaltyStamp.count({ where: { tenantId: tenant.id, createdAt: range } }),
    prisma.reward.findMany({
      where: { tenantId: tenant.id, grantedAt: range },
      select: { status: true },
    }),
    getMonthlyRevenue(tenant.id, 12),
  ]);

  const monthlyIncomeSeries = monthlyRevenue.map((m) => ({
    x: m.label,
    y: m.income,
  }));
  const bestMonth = monthlyRevenue.reduce(
    (best, m) => (m.income > best.income ? m : best),
    monthlyRevenue[0] ?? {
      key: "",
      year: 0,
      month: 0,
      label: "—",
      income: 0,
      count: 0,
    },
  );
  const totalLast12 = monthlyRevenue.reduce((acc, m) => acc + m.income, 0);

  // Turnos
  const totalAppts = appointments.length;
  const pending = appointments.filter((a) => a.status === "PENDING").length;
  const cancelled = appointments.filter((a) => a.status === "CANCELLED").length;
  const completed = appointments.filter((a) => a.status === "COMPLETED").length;
  const noShow = appointments.filter((a) => a.status === "NO_SHOW").length;
  const attendance =
    completed + noShow > 0 ? Math.round((completed / (completed + noShow)) * 100) : 0;

  // Comercial
  const paidVisits = visits.filter((v) => !v.isFree);
  const income = paidVisits.reduce((acc, v) => acc + toNumber(v.price), 0);

  const customerSet = new Set(
    visits.map((v) => v.customerId).filter((cid): cid is string => !!cid),
  );
  const recurring = [...customerSet].filter(
    (cid) => visits.filter((v) => v.customerId === cid).length >= 2,
  ).length;

  const byService = new Map<string, number>();
  for (const v of visits) {
    const n = v.serviceNameSnapshot ?? "Otro";
    byService.set(n, (byService.get(n) ?? 0) + 1);
  }
  const topServices = [...byService.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const byBarber = new Map<string, number>();
  for (const v of visits) {
    if (!v.barberId) continue;
    const n = v.barber?.user
      ? `${v.barber.user.name} ${v.barber.user.lastName}`
      : "Barbero";
    byBarber.set(n, (byBarber.get(n) ?? 0) + 1);
  }
  const topBarbers = [...byBarber.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  // Fidelización
  const rewardsGranted = rewards.length;
  const rewardsRedeemed = rewards.filter((r) => r.status === "REDEEMED").length;
  const rewardsPending = rewards.filter((r) => r.status === "AVAILABLE").length;

  // Series diarias
  const byDay = new Map<string, number>();
  for (const a of appointments) {
    const k = toDateKey(a.startsAt);
    byDay.set(k, (byDay.get(k) ?? 0) + 1);
  }
  const daySeries: Array<{ x: string; y: number }> = [];
  const days = Math.round((to.getTime() - from.getTime()) / 86400000) + 1;
  if (days <= 31) {
    for (let i = 0; i < days; i++) {
      const d = new Date(from);
      d.setDate(from.getDate() + i);
      const k = toDateKey(d);
      daySeries.push({ x: `${d.getDate()}`, y: byDay.get(k) ?? 0 });
    }
  } else {
    // agrupado por semana
    const weekMap = new Map<string, number>();
    for (const [k, v] of byDay) {
      const d = new Date(k + "T00:00:00");
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const wk = toDateKey(monday);
      weekMap.set(wk, (weekMap.get(wk) ?? 0) + v);
    }
    for (const [wk, v] of weekMap) {
      daySeries.push({ x: wk.slice(5), y: v });
    }
    daySeries.sort((a, b) => a.x.localeCompare(b.x));
  }

  const serviceSeries = topServices.map(([name, count]) => ({ x: name, y: count }));

  const prevFrom = new Date(from);
  prevFrom.setMonth(prevFrom.getMonth() - 1);
  const prevTo = new Date(prevFrom.getFullYear(), prevFrom.getMonth() + 1, 0);
  const nextFrom = new Date(from);
  nextFrom.setMonth(nextFrom.getMonth() + 1);
  const nextTo = new Date(nextFrom.getFullYear(), nextFrom.getMonth() + 1, 0);

  const fmt = (d: Date) => toDateKey(d);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Estadísticas"
        description="Métricas de turnos, ingresos y fidelización."
        icon={BarChart3}
        actions={
          <Button asChild variant="outline">
            <Link href={`/api/stats/export?from=${fmt(from)}&to=${fmt(to)}`}>
              <Download className="h-4 w-4" /> Exportar CSV
            </Link>
          </Button>
        }
      />

      {/* Selector de período */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link
          href={`/panel/estadisticas?from=${fmt(prevFrom)}&to=${fmt(prevTo)}`}
          aria-label="Período anterior"
          className="flex h-10 w-10 items-center justify-center rounded-lg border hover:bg-accent sm:h-9 sm:w-9"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <form
          className="order-3 grid w-full grid-cols-2 gap-2 sm:order-none sm:flex sm:w-auto sm:items-center"
          method="GET"
          action="/panel/estadisticas"
        >
          <input
            type="date"
            name="from"
            aria-label="Desde"
            defaultValue={fmt(from)}
            className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-2.5 text-sm sm:h-9 sm:w-auto sm:px-3"
          />
          <input
            type="date"
            name="to"
            aria-label="Hasta"
            defaultValue={fmt(to)}
            className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-2.5 text-sm sm:h-9 sm:w-auto sm:px-3"
          />
          <Button type="submit" size="sm" className="col-span-2 h-10 sm:col-span-1 sm:h-8">
            Aplicar
          </Button>
        </form>
        <Link
          href={`/panel/estadisticas?from=${fmt(nextFrom)}&to=${fmt(nextTo)}`}
          aria-label="Período siguiente"
          className="flex h-10 w-10 items-center justify-center rounded-lg border hover:bg-accent sm:h-9 sm:w-9"
        >
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Turnos */}
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Turnos
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Total de turnos" value={totalAppts} icon={BarChart3} />
        <StatCard label="Pendientes" value={pending} icon={BarChart3} />
        <StatCard label="Finalizados" value={completed} icon={BarChart3} />
        <StatCard label="Cancelados" value={cancelled} icon={BarChart3} />
        <StatCard label="Ausentes" value={noShow} icon={BarChart3} />
        <StatCard label="Asistencia" value={`${attendance}%`} icon={BarChart3} accent />
      </div>

      {/* Comercial */}
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Comercial
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Cortes realizados" value={visits.length} icon={BarChart3} />
        <StatCard label="Ingresos" value={formatCurrency(income)} icon={BarChart3} accent />
        <StatCard label="Clientes nuevos" value={newCustomers} icon={BarChart3} />
        <StatCard label="Clientes recurrentes" value={recurring} icon={BarChart3} />
      </div>

      {/* Fidelización */}
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Fidelización
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Sellos generados" value={stamps} icon={BarChart3} />
        <StatCard label="Premios otorgados" value={rewardsGranted} icon={BarChart3} />
        <StatCard label="Premios canjeados" value={rewardsRedeemed} icon={BarChart3} />
        <StatCard label="Premios pendientes" value={rewardsPending} icon={BarChart3} />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Ingresos mes a mes (últimos 12 meses)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Últimos 12 meses
              </p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(totalLast12)}</p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Mejor mes
              </p>
              <p className="mt-1 text-xl font-bold">
                {bestMonth.income > 0
                  ? `${bestMonth.label} · ${formatCurrency(bestMonth.income)}`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Promedio mensual
              </p>
              <p className="mt-1 text-xl font-bold">
                {formatCurrency(totalLast12 / Math.max(monthlyRevenue.length, 1))}
              </p>
            </div>
          </div>
          <SimpleBar
            data={monthlyIncomeSeries}
            xKey="x"
            yKey="y"
            color="var(--brand)"
            height={260}
          />
          <div className="mt-4 overflow-x-auto">
            <Table className="min-w-[420px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Mes</TableHead>
                  <TableHead className="text-right">Cortes pagos</TableHead>
                  <TableHead className="text-right">Ingresos</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...monthlyRevenue].reverse().map((m) => (
                  <TableRow key={m.key}>
                    <TableCell className="font-medium">{m.label}</TableCell>
                    <TableCell className="text-right">{m.count}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.income)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Solo cortes pagos (sin premios canjeados). Los meses sin movimientos figuran en $0.
          </p>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Actividad diaria</CardTitle>
          </CardHeader>
          <CardContent>
            <SimpleBar data={daySeries} xKey="x" yKey="y" height={240} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Servicios más realizados</CardTitle>
          </CardHeader>
          <CardContent>
            <SimpleBar data={serviceSeries} xKey="x" yKey="y" color="var(--success)" height={240} />
          </CardContent>
        </Card>
      </div>

      {topBarbers.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Barberos con mayor actividad</CardTitle>
          </CardHeader>
          <CardContent>
            <Table className="min-w-[320px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Barbero</TableHead>
                  <TableHead className="text-right">Cortes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topBarbers.map(([name, count]) => (
                  <TableRow key={name}>
                    <TableCell className="font-medium">{name}</TableCell>
                    <TableCell className="text-right">{count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
