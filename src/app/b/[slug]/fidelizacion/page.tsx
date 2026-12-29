import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getTenantSettings } from "@/lib/services/settings";
import { hasModule } from "@/lib/modules";
import { getPublicCustomerId } from "@/lib/public-session";
import { shortCode, toNumber } from "@/lib/utils";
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
    <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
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
          className="shrink-0 text-sm text-muted-foreground hover:underline"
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
        <div className="mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-10">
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

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setHours(0, 0, 0, 0);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const [servicesRaw, barbersRaw, appointmentsRaw, requestsRaw] =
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
      prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          customerId: customer.id,
          startsAt: { gte: sevenDaysAgo },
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

    const barberName = a.barber?.user
      ? `${a.barber.user.name} ${a.barber.user.lastName}`.trim()
      : null;

    return {
      id: a.id,
      code: shortCode(a.id),
      serviceId: a.serviceId,
      serviceName: a.service.name,
      barberName,
      price: toNumber(a.price),
      startsAt: a.startsAt.toISOString(),
      state,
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
      <div className="mx-auto max-w-2xl px-4 py-5 sm:px-6 sm:py-8">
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
