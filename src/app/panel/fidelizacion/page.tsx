import { CreditCard, Gift, Star, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import type { ServiceRequestStatus, ServiceRequestType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireTenantModule } from "@/lib/access";
import { PageHeader, StatCard } from "@/components/page-header";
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
import { EmptyState } from "@/components/ui/empty-state";
import { getTenantSettings } from "@/lib/services/settings";
import { shortCode, toNumber } from "@/lib/utils";
import { RequestsSection, type RequestRow } from "./requests-section";

export default async function FidelityPage() {
  const { user, tenant } = await requireTenantModule("FIDELIZACION");
  const settings = await getTenantSettings(tenant.id);
  const stampsPer = settings.stampsPerReward;

  let barberScopeId: string | null = null;
  if (user.role === "BARBER") {
    const barber = await prisma.barber.findFirst({
      where: { tenantId: tenant.id, userId: user.id },
      select: { id: true },
    });
    barberScopeId = barber?.id ?? null;
  }
  const barberScopeFilter = barberScopeId
    ? { OR: [{ barberId: barberScopeId }, { barberId: null }] }
    : {};

  const requestInclude = {
    customer: true,
    service: true,
    barber: { include: { user: { select: { name: true, lastName: true } } } },
    appointment: {
      include: {
        service: true,
        barber: {
          include: { user: { select: { name: true, lastName: true } } },
        },
      },
    },
    resolvedBy: { select: { name: true, lastName: true } },
  } as const;

  const [cards, totals, pendingRequests, resolvedRequests] = await Promise.all([
    prisma.loyaltyCard.findMany({
      where: { tenantId: tenant.id },
      include: { customer: true },
      orderBy: { updatedAt: "desc" },
      take: 500,
    }),
    prisma.loyaltyCard.aggregate({
      where: { tenantId: tenant.id },
      _sum: { totalStamps: true, rewardsRedeemed: true },
      _count: true,
    }),
    prisma.serviceRequest.findMany({
      where: {
        tenantId: tenant.id,
        status: "PENDING",
        ...barberScopeFilter,
      },
      include: requestInclude,
      orderBy: { createdAt: "desc" },
    }),
    prisma.serviceRequest.findMany({
      where: {
        tenantId: tenant.id,
        status: { in: ["CONFIRMED", "REJECTED", "CANCELLED"] },
        ...barberScopeFilter,
      },
      include: requestInclude,
      orderBy: [{ resolvedAt: "desc" }, { createdAt: "desc" }],
      take: 20,
    }),
  ]);

  const rewardedCount = await prisma.reward.count({
    where: { tenantId: tenant.id, status: "REDEEMED" },
  });
  const availableRewards = await prisma.reward.count({
    where: { tenantId: tenant.id, status: "AVAILABLE" },
  });

  type RequestWithRelations = (typeof pendingRequests)[number];

  function mapRequest(r: RequestWithRelations): RequestRow {
    const appt = r.appointment;
    const barberUser = r.barber?.user ?? appt?.barber?.user ?? null;
    const serviceName =
      r.serviceNameSnapshot ?? appt?.service?.name ?? r.service.name;
    const price = toNumber(
      r.priceSnapshot ?? appt?.price ?? r.service.price,
    );
    const dateTime =
      r.type === "WITH_APPOINTMENT" && appt
        ? appt.startsAt.toISOString()
        : (r.serviceDate ?? r.createdAt).toISOString();
    const guestName =
      appt && appt.customerId === null
        ? `${appt.guestName ?? ""} ${appt.guestLastName ?? ""}`.trim() || null
        : null;
    return {
      id: r.id,
      customerName: `${r.customer.name} ${r.customer.lastName}`,
      dni: r.customer.dni,
      guestName,
      serviceName,
      price,
      barberName: barberUser
        ? `${barberUser.name} ${barberUser.lastName}`.trim()
        : null,
      dateTime,
      createdAt: r.createdAt.toISOString(),
      type: r.type as ServiceRequestType,
      status: r.status as ServiceRequestStatus,
      appointmentId: r.appointmentId,
      appointmentCode: r.appointmentId ? shortCode(r.appointmentId) : null,
      attentionTypeLabel:
        r.type === "WALK_IN"
          ? "Atención por orden de llegada — Sin turno previo"
          : "Tenía turno agendado",
      customerNameForReceipt: r.customer.name,
      customerLastNameForReceipt: r.customer.lastName,
      notes: r.notes,
      rejectionReason: r.rejectionReason,
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      resolvedByName: r.resolvedBy
        ? `${r.resolvedBy.name} ${r.resolvedBy.lastName}`.trim()
        : null,
      visitId: r.visitId,
    };
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Fidelización"
        description="Tarjetas, sellos, premios y solicitudes de acreditación por QR."
        icon={CreditCard}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Sellos generados" value={totals._sum.totalStamps ?? 0} icon={Star} accent />
        <StatCard label="Premios disponibles" value={availableRewards} icon={Gift} />
        <StatCard label="Premios canjeados" value={rewardedCount} icon={CheckCircle2} />
        <StatCard label="Tarjetas activas" value={totals._count} icon={CreditCard} />
      </div>

      <div className="mt-6 grid gap-6">
        <RequestsSection
          tenantName={tenant.name}
          pending={pendingRequests.map(mapRequest)}
          resolved={resolvedRequests.map(mapRequest)}
        />

        <Card>
          <CardHeader>
            <CardTitle>Tarjetas de fidelización</CardTitle>
          </CardHeader>
          <CardContent>
            {cards.length === 0 ? (
              <EmptyState
                title="Sin tarjetas"
                description="Cuando registres clientes y cortes, aparecerán aquí."
              />
            ) : (
              <Table className="min-w-[680px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>DNI</TableHead>
                    <TableHead>Progreso</TableHead>
                    <TableHead className="text-right">Disponibles</TableHead>
                    <TableHead className="text-right">Canjeados</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cards.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">
                        {c.customer.name} {c.customer.lastName}
                      </TableCell>
                      <TableCell>{c.customer.dni}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex gap-0.5">
                            {Array.from({ length: stampsPer }).map((_, i) => (
                              <Star
                                key={i}
                                className={
                                  i < c.stampsCurrent
                                    ? "h-3.5 w-3.5 fill-brand text-brand"
                                    : "h-3.5 w-3.5 text-muted-foreground/30"
                                }
                              />
                            ))}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {c.stampsCurrent}/{stampsPer}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {c.rewardsAvailable > 0 ? (
                          <Badge variant="success">{c.rewardsAvailable}</Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right">{c.rewardsRedeemed}</TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/panel/clientes/${c.customerId}`}
                          className="text-sm text-primary hover:underline"
                        >
                          Ver ficha
                        </Link>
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
  );
}
