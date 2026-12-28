import { CreditCard } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { PlansClient } from "./plans-client";

export default async function PlansPage() {
  const [plans, tenants, subscriptions] = await Promise.all([
    prisma.plan.findMany({
      orderBy: { monthlyFee: "asc" },
      include: { _count: { select: { subscriptions: true } } },
    }),
    prisma.tenant.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.subscription.findMany({
      include: { tenant: { select: { name: true } }, plan: { select: { name: true } } },
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const planRows = plans.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    monthlyFee: toNumber(p.monthlyFee),
    userLimit: p.userLimit,
    features: p.features,
    active: p.active,
    _count: p._count,
  }));

  const subscriptionRows = subscriptions.map((s) => ({
    id: s.id,
    planName: s.planName,
    status: s.status,
    tenant: s.tenant,
    plan: s.plan,
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Planes comerciales"
        description="Estructura de planes y suscripciones (sin cobros)."
        icon={CreditCard}
      />
      <PlansClient plans={planRows} tenants={tenants} subscriptions={subscriptionRows} />
    </div>
  );
}
