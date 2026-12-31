import { prisma } from "@/lib/prisma";
import { requireTenantModule } from "@/lib/access";
import { hasModule } from "@/lib/modules";
import { getTenantSettings } from "@/lib/services/settings";
import { toDateKey, parseDateKey, toNumber } from "@/lib/utils";
import { AgendaClient } from "./agenda-client";

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string }>;
}) {
  const { user, tenant } = await requireTenantModule("AGENDA");
  const tenantId = tenant.id;
  const sp = await searchParams;

  const view = (sp.view as "day" | "week" | "month") || "day";
  const date = parseDateKey(sp.date || toDateKey(new Date()));

  // Rango visible
  let start: Date;
  let end: Date;
  if (view === "day") {
    start = new Date(date);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setDate(end.getDate() + 1);
  } else if (view === "week") {
    const dow = (date.getDay() + 6) % 7; // lunes = 0
    start = new Date(date);
    start.setDate(date.getDate() - dow);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setDate(end.getDate() + 7);
  } else {
    start = new Date(date.getFullYear(), date.getMonth(), 1);
    end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  }

  let barberScopeId: string | null = null;
  if (user.role === "BARBER") {
    const barber = await prisma.barber.findFirst({
      where: { tenantId, userId: user.id },
    });
    barberScopeId = barber?.id ?? null;
  }

  const [appointments, barbers, services, customers, settings] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        tenantId,
        startsAt: { gte: start, lt: end },
        ...(barberScopeId ? { barberId: barberScopeId } : {}),
      },
      orderBy: { startsAt: "asc" },
      include: {
        customer: true,
        service: true,
        barber: { include: { user: true } },
      },
    }),
    prisma.barber.findMany({
      where: { tenantId },
      include: { user: { select: { name: true, lastName: true } } },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    }),
    prisma.service.findMany({
      where: { tenantId, active: true },
      orderBy: { name: "asc" },
    }),
    prisma.customer.findMany({
      where: { tenantId },
      orderBy: { lastName: "asc" },
      take: 500,
    }),
    getTenantSettings(tenantId),
  ]);

  const data = {
    view,
    date: toDateKey(date),
    modality: tenant.modality,
    isAdmin: user.role === "ADMIN",
    barberScopeId,
    loyaltyEnabled: hasModule(tenant.modules, "FIDELIZACION"),
    defaultDurationMin: settings.slotDurationMin,
    appointments: appointments.map((a) => ({
      id: a.id,
      customerId: a.customerId,
      customerDni: a.customer?.dni ?? null,
      isGuest: !a.customer,
      customerName: a.customer
        ? `${a.customer.name} ${a.customer.lastName}`
        : `${a.guestName ?? ""} ${a.guestLastName ?? ""}`.trim() || "Sin nombre",
      serviceId: a.serviceId,
      serviceName: a.service.name,
      barberId: a.barberId,
      barberName: `${a.barber?.user?.name ?? ""} ${a.barber?.user?.lastName ?? ""}`.trim(),
      startsAt: a.startsAt.toISOString(),
      endsAt: a.endsAt.toISOString(),
      price: toNumber(a.price),
      durationMin: a.durationMin,
      status: a.status,
      source: a.source,
      notes: a.notes,
    })),
    barbers: barbers.map((b) => ({
      id: b.id,
      name: `${b.user?.name ?? ""} ${b.user?.lastName ?? ""}`.trim(),
      active: b.active,
      isPrimary: b.isPrimary,
    })),
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      durationMin: s.durationMin,
      price: toNumber(s.price),
    })),
    customers: customers.map((c) => ({
      id: c.id,
      name: `${c.name} ${c.lastName}`,
      dni: c.dni,
    })),
  };

  return <AgendaClient data={data} />;
}
