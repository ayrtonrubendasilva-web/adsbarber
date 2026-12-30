import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getTenantSettings } from "@/lib/services/settings";
import { hasModule } from "@/lib/modules";
import { getPublicCustomerId } from "@/lib/public-session";
import {
  argentinaDayRange,
  normalizePersonName,
  shortCode,
  toNumber,
} from "@/lib/utils";
import {
  FidelityEntry,
  FidelityPortal,
  type PublicAppointment,
  type PublicAppointmentState,
  type PublicRequest,
} from "./fidelity-client";

export default async function PublicFidelityPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (
    !tenant ||
    tenant.status !== "ACTIVE" ||
    !hasModule(tenant.modules, "FIDELIZACION")
  ) {
    notFound();
  }

  const settings = await getTenantSettings(tenant.id);
  const stampsPer = settings.stampsPerReward;

  const customerId = await getPublicCustomerId(tenant.id);
  const customer = customerId
    ? await prisma.customer.findFirst({
        where: { id: customerId, tenantId: tenant.id },
        include: {
          loyaltyCard: {
            include: {
              rewards: {
                where: { status: "AVAILABLE" },
                orderBy: { grantedAt: "desc" },
              },
            },
          },
          visits: { orderBy: { date: "desc" }, take: 10 },
        },
      })
    : null;

  const header = (
    <header className="sticky top-0 z-20 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              className="h-9 w-9 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/15 text-sm font-bold text-brand">
              {tenant.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate font-semibold leading-tight">
              {tenant.name}
            </div>
            <div className="text-[11px] text-muted-foreground">
              Club de fidelización
            </div>
          </div>
        </div>
        <a
          href={`/b/${slug}`}
          className="shrink-0 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          Inicio
        </a>
      </div>
    </header>
  );

  if (!customer) {
    return (
      <main className="brand-texture min-h-screen">
        {header}
        <div className="mx-auto max-w-xl px-4 py-8 pb-12 sm:px-6 sm:py-10">
          <div className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/15 text-brand">
              <span className="text-2xl">★</span>
            </div>
            <h1 className="text-2xl font-bold sm:text-3xl">
              Sumá sellos en {tenant.name}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Ingresá con tu DNI o registrate para ver tu tarjeta, tus premios y
              solicitar tus sellos. Esta identificación sirve solo para esta
              barbería.
            </p>
          </div>
          <div className="mt-6">
            <FidelityEntry slug={slug} />
          </div>
        </div>
      </main>
    );
  }

  const today = argentinaDayRange();

  const [servicesRaw, barbersRaw, appointmentsRaw, guestAppointmentsRaw, requestsRaw] =
    await Promise.all([
      prisma.service.findMany({
        where: { tenantId: tenant.id, active: true },
        orderBy: { name: "asc" },
      }),
      prisma.barber.findMany({
        where: { tenantId: tenant.id, active: true },
        include: { user: { select: { name: true, lastName: true } } },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      }),
      // Turnos de hoy ya vinculados a este cliente.
      prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          customerId: customer.id,
          startsAt: { gte: today.start, lt: today.end },
        },
        include: {
          service: true,
          barber: { include: { user: { select: { name: true, lastName: true } } } },
          visit: { select: { id: true } },
          serviceRequest: { select: { id: true, status: true } },
        },
        orderBy: { startsAt: "desc" },
        take: 30,
      }),
      // Turnos de hoy cargados solo con nombre y apellido (sin DNI) que todavía
      // no fueron reclamados ni acreditados: el cliente puede elegir el suyo.
      prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          customerId: null,
          status: "PENDING",
          startsAt: { gte: today.start, lt: today.end },
          visit: { is: null },
          serviceRequest: { is: null },
        },
        include: {
          service: true,
          barber: { include: { user: { select: { name: true, lastName: true } } } },
        },
        orderBy: { startsAt: "asc" },
        take: 50,
      }),
      prisma.serviceRequest.findMany({
        where: { tenantId: tenant.id, customerId: customer.id },
        include: {
          service: true,
          barber: { include: { user: { select: { name: true, lastName: true } } } },
          appointment: {
            include: {
              service: true,
              barber: {
                include: {
                  user: { select: { name: true, lastName: true } },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

  const barberNameOf = (a: {
    barber?: { user?: { name: string; lastName: string } | null } | null;
  }): string | null =>
    a.barber?.user
      ? `${a.barber.user.name} ${a.barber.user.lastName}`.trim()
      : null;

  const appointments: PublicAppointment[] = appointmentsRaw.map((a) => {
    let state: PublicAppointmentState;
    if (a.visit || a.status === "COMPLETED") state = "CREDITED";
    else if (a.serviceRequest?.status === "PENDING") state = "PENDING_REQUEST";
    else if (
      a.serviceRequest?.status === "REJECTED" ||
      a.serviceRequest?.status === "CANCELLED"
    )
      state = "REJECTED";
    else if (a.status === "CANCELLED") state = "CANCELLED";
    else if (a.status === "NO_SHOW") state = "NO_SHOW";
    else state = "SELECTABLE";

    return {
      id: a.id,
      code: shortCode(a.id),
      serviceId: a.serviceId,
      serviceName: a.service.name,
      barberName: barberNameOf(a),
      price: toNumber(a.price),
      startsAt: a.startsAt.toISOString(),
      state,
      isGuest: false,
      guestName: null,
      nameMatches: false,
    };
  });

  // Turnos pendientes primero para facilitar la selección.
  appointments.sort((a, b) => {
    const rank = (s: PublicAppointmentState) =>
      s === "SELECTABLE" ? 0 : s === "PENDING_REQUEST" ? 1 : 2;
    const d = rank(a.state) - rank(b.state);
    if (d !== 0) return d;
    return new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime();
  });

  const customerFullName = normalizePersonName(
    `${customer.name} ${customer.lastName}`,
  );
  const customerReverseName = normalizePersonName(
    `${customer.lastName} ${customer.name}`,
  );

  const guestAppointments: PublicAppointment[] = guestAppointmentsRaw
    .map((a) => {
      const guestName =
        `${a.guestName ?? ""} ${a.guestLastName ?? ""}`.trim() || null;
      const normalizedGuest = normalizePersonName(guestName);
      const nameMatches =
        normalizedGuest.length > 0 &&
        (normalizedGuest === customerFullName ||
          normalizedGuest === customerReverseName);
      return {
        id: a.id,
        code: shortCode(a.id),
        serviceId: a.serviceId,
        serviceName: a.service.name,
        barberName: barberNameOf(a),
        price: toNumber(a.price),
        startsAt: a.startsAt.toISOString(),
        state: "SELECTABLE" as PublicAppointmentState,
        isGuest: true,
        guestName,
        nameMatches,
      };
    })
    // Primero los que coinciden con el nombre del cliente, luego por hora.
    .sort((a, b) => {
      if (a.nameMatches !== b.nameMatches) return a.nameMatches ? -1 : 1;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });

  const requests: PublicRequest[] = requestsRaw.map((r) => {
    const appt = r.appointment;
    const barberUser = r.barber?.user ?? appt?.barber?.user ?? null;
    return {
      id: r.id,
      type: r.type,
      status: r.status,
      serviceName:
        r.serviceNameSnapshot ?? appt?.service?.name ?? r.service.name,
      barberName: barberUser
        ? `${barberUser.name} ${barberUser.lastName}`.trim()
        : null,
      dateTime:
        r.type === "WITH_APPOINTMENT" && appt
          ? appt.startsAt.toISOString()
          : (r.serviceDate ?? r.createdAt).toISOString(),
      price: toNumber(r.priceSnapshot ?? appt?.price ?? r.service.price),
      appointmentCode: r.appointmentId ? shortCode(r.appointmentId) : null,
      notes: r.notes,
      rejectionReason: r.rejectionReason,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const card = customer.loyaltyCard;

  return (
    <main className="brand-texture min-h-screen">
      {header}
      <div className="mx-auto max-w-2xl px-4 py-5 pb-12 sm:px-6 sm:py-8">
        <FidelityPortal
          slug={slug}
          tenantName={tenant.name}
          customer={{
            name: customer.name,
            lastName: customer.lastName,
            dni: customer.dni,
          }}
          card={{
            stampsCurrent: card?.stampsCurrent ?? 0,
            rewardsAvailable: card?.rewardsAvailable ?? 0,
            rewardsRedeemed: card?.rewardsRedeemed ?? 0,
            totalStamps: card?.totalStamps ?? 0,
          }}
          stampsPer={stampsPer}
          services={servicesRaw.map((s) => ({
            id: s.id,
            name: s.name,
            price: toNumber(s.price),
          }))}
          barbers={barbersRaw.map((b) => ({
            id: b.id,
            name: `${b.user?.name ?? ""} ${b.user?.lastName ?? ""}`.trim(),
          }))}
          appointments={appointments}
          guestAppointments={guestAppointments}
          requests={requests}
          visits={customer.visits.map((v) => ({
            id: v.id,
            serviceName: v.serviceNameSnapshot ?? "Corte",
            date: v.date.toISOString(),
            isFree: v.isFree,
          }))}
        />
      </div>
    </main>
  );
}
