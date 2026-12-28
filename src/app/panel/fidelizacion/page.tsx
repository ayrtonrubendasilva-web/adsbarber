import { CreditCard, Gift, Star, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireTenantUser } from "@/lib/access";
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
import { RequestsSection } from "./requests-section";

export default async function FidelityPage() {
  const { tenant } = await requireTenantUser();
  const settings = await getTenantSettings(tenant.id);
  const stampsPer = settings.stampsPerReward;

  const [cards, totals, pendingRequests] = await Promise.all([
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
      where: { tenantId: tenant.id, status: "PENDING" },
      include: {
        customer: true,
        service: true,
        barber: { include: { user: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const rewardedCount = await prisma.reward.count({
    where: { tenantId: tenant.id, status: "REDEEMED" },
  });
  const availableRewards = await prisma.reward.count({
    where: { tenantId: tenant.id, status: "AVAILABLE" },
  });

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Fidelización"
        description="Tarjetas, sellos y premios de tus clientes."
        icon={CreditCard}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Sellos generados" value={totals._sum.totalStamps ?? 0} icon={Star} accent />
        <StatCard label="Premios disponibles" value={availableRewards} icon={Gift} />
        <StatCard label="Premios canjeados" value={rewardedCount} icon={CheckCircle2} />
        <StatCard label="Tarjetas activas" value={totals._count} icon={CreditCard} />
      </div>

      <div className="mt-6 grid gap-6">
        <RequestsSection
          requests={pendingRequests.map((r) => ({
            id: r.id,
            customerName: `${r.customer.name} ${r.customer.lastName}`,
            serviceName: r.service.name,
            barberName: r.barber?.user
              ? `${r.barber.user.name} ${r.barber.user.lastName}`
              : null,
            createdAt: r.createdAt.toISOString(),
          }))}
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
              <Table>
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
