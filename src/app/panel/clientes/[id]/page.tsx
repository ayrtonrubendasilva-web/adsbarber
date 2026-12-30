import { notFound } from "next/navigation";
import { Star, Gift, Scissors, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantModule } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getTenantSettings } from "@/lib/services/settings";
import { formatCurrency, formatDateTime, formatDate, toNumber } from "@/lib/utils";
import { APPOINTMENT_STATUS, APPOINTMENT_STATUS_BADGE } from "@/lib/constants";
import { CustomerActions } from "./customer-actions";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { tenant } = await requireTenantModule("CLIENTES");
  const settings = await getTenantSettings(tenant.id);

  const customer = await prisma.customer.findFirst({
    where: { id, tenantId: tenant.id },
    include: {
      loyaltyCard: {
        include: {
          stamps: { orderBy: { createdAt: "desc" }, take: 10 },
          rewards: { orderBy: { grantedAt: "desc" } },
        },
      },
      visits: {
        orderBy: { date: "desc" },
        include: { barber: { include: { user: true } } },
        take: 50,
      },
      appointments: {
        orderBy: { startsAt: "desc" },
        include: { service: true, barber: { include: { user: true } } },
        take: 30,
      },
    },
  });
  if (!customer) notFound();

  const [services, barbers] = await Promise.all([
    prisma.service.findMany({ where: { tenantId: tenant.id, active: true } }),
    prisma.barber.findMany({
      where: { tenantId: tenant.id, active: true },
      include: { user: { select: { name: true, lastName: true } } },
    }),
  ]);

  const card = customer.loyaltyCard;
  const stampsPer = settings.stampsPerReward;
  const availableRewards = card?.rewards.filter((r) => r.status === "AVAILABLE") ?? [];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={`${customer.name} ${customer.lastName}`}
        description={`DNI ${customer.dni}`}
        icon={Gift}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Tarjeta de fidelización */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Tarjeta de fidelización</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border bg-gradient-to-br from-brand/10 to-transparent p-4">
              <div className="text-sm text-muted-foreground">Sellos</div>
              <div className="mt-1 text-3xl font-bold">
                {card?.stampsCurrent ?? 0}
                <span className="text-lg text-muted-foreground">/{stampsPer}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Array.from({ length: stampsPer }).map((_, i) => (
                  <Star
                    key={i}
                    className={
                      i < (card?.stampsCurrent ?? 0)
                        ? "h-5 w-5 fill-brand text-brand"
                        : "h-5 w-5 text-muted-foreground/30"
                    }
                  />
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="min-w-0">
                  <div className="font-bold">{card?.rewardsAvailable ?? 0}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Premios disponibles</div>
                </div>
                <div className="min-w-0">
                  <div className="font-bold">{card?.totalStamps ?? 0}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Sellos totales</div>
                </div>
                <div className="min-w-0">
                  <div className="font-bold">{card?.rewardsRedeemed ?? 0}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Canjeados</div>
                </div>
              </div>
            </div>

            {availableRewards.length > 0 && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-medium">Premios disponibles</p>
                {availableRewards.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <Gift className="h-4 w-4 shrink-0 text-success" /> Corte gratis
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(r.grantedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Acciones + historial */}
        <div className="space-y-4 lg:col-span-2">
          <CustomerActions
            customerId={customer.id}
            customerName={`${customer.name} ${customer.lastName}`}
            services={services.map((s) => ({
              id: s.id,
              name: s.name,
              price: toNumber(s.price),
            }))}
            barbers={barbers.map((b) => ({
              id: b.id,
              name: `${b.user?.name ?? ""} ${b.user?.lastName ?? ""}`.trim(),
            }))}
            rewards={availableRewards.map((r) => ({ id: r.id }))}
            whatsapp={customer.whatsapp}
            tenantName={tenant.name}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scissors className="h-4 w-4" /> Historial de cortes
              </CardTitle>
            </CardHeader>
            <CardContent>
              {customer.visits.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Sin cortes registrados.
                </p>
              ) : (
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Servicio</TableHead>
                      <TableHead>Barbero</TableHead>
                      <TableHead className="text-right">Precio</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customer.visits.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell>{formatDate(v.date)}</TableCell>
                        <TableCell>{v.serviceNameSnapshot ?? "—"}</TableCell>
                        <TableCell>
                          {v.barber?.user ? `${v.barber.user.name} ${v.barber.user.lastName}` : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          {v.isFree ? (
                            <Badge variant="success">Gratis</Badge>
                          ) : (
                            formatCurrency(v.price)
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4" /> Turnos
              </CardTitle>
            </CardHeader>
            <CardContent>
              {customer.appointments.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Sin turnos.
                </p>
              ) : (
                <Table className="min-w-[420px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Servicio</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customer.appointments.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell>{formatDateTime(a.startsAt)}</TableCell>
                        <TableCell>{a.service.name}</TableCell>
                        <TableCell>
                          <Badge variant={APPOINTMENT_STATUS_BADGE[a.status]}>
                            {APPOINTMENT_STATUS[a.status]}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
