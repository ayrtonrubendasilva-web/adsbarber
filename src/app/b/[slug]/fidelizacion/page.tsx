import { notFound } from "next/navigation";
import { Star, Gift, CreditCard } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getTenantSettings } from "@/lib/services/settings";
import { formatDate } from "@/lib/utils";
import { RegisterForm, RequestCutForm } from "./fidelity-client";

export default async function PublicFidelityPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ dni?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (!tenant || tenant.status !== "ACTIVE") notFound();

  const settings = await getTenantSettings(tenant.id);
  const stampsPer = settings.stampsPerReward;
  const services = await prisma.service.findMany({
    where: { tenantId: tenant.id, active: true },
    orderBy: { name: "asc" },
  });

  const dni = sp.dni?.trim();

  let customer = null;
  let card = null;
  let rewards: Array<{ id: string; status: string; grantedAt: Date; redeemedAt: Date | null }> = [];
  let visits: Array<{ id: string; date: Date; serviceNameSnapshot: string | null; isFree: boolean }> = [];

  if (dni) {
    const found = await prisma.customer.findFirst({
      where: { tenantId: tenant.id, dni },
      include: {
        loyaltyCard: { include: { rewards: { orderBy: { grantedAt: "desc" } } } },
        visits: { orderBy: { date: "desc" }, take: 10 },
      },
    });
    if (found) {
      customer = found;
      card = found.loyaltyCard;
      rewards = found.loyaltyCard?.rewards ?? [];
      visits = found.visits;
    }
  }

  return (
    <main className="brand-texture min-h-screen">
      <header className="border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            {tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tenant.logoUrl} alt={tenant.name} className="h-8 w-8 rounded-lg object-cover" />
            ) : (
              <CreditCard className="h-6 w-6 text-brand" />
            )}
            <span className="font-semibold">{tenant.name}</span>
          </div>
          <a href={`/b/${slug}`} className="text-sm text-muted-foreground hover:underline">
            Inicio
          </a>
        </div>
      </header>

      <div className="mx-auto max-w-xl px-6 py-10">
        <h1 className="text-center text-2xl font-bold">Mi tarjeta de fidelización</h1>

        {!dni && (
          <div className="mt-8">
            <p className="text-center text-sm text-muted-foreground">
              Ingresá tu DNI para ver tus sellos y premios.
            </p>
            <form method="GET" className="mt-4 flex gap-2">
              <input
                name="dni"
                placeholder="DNI"
                className="h-10 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                required
              />
              <button
                type="submit"
                className="rounded-md bg-brand px-4 text-sm font-medium text-brand-foreground hover:bg-brand/90"
              >
                Buscar
              </button>
            </form>
          </div>
        )}

        {dni && !customer && (
          <div className="mt-8">
            <p className="text-center text-sm text-muted-foreground">
              No encontramos un cliente con ese DNI. ¡Registrate para empezar a sumar sellos!
            </p>
            <RegisterForm slug={slug} dni={dni} />
          </div>
        )}

        {dni && customer && (
          <div className="mt-8 space-y-6">
            {/* Tarjeta */}
            <div className="rounded-2xl border bg-card p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-muted-foreground">Cliente</div>
                  <div className="font-semibold">
                    {customer.name} {customer.lastName}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">Sellos</div>
                  <div className="text-2xl font-bold">
                    {card?.stampsCurrent ?? 0}
                    <span className="text-base text-muted-foreground">/{stampsPer}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex justify-center gap-2">
                {Array.from({ length: stampsPer }).map((_, i) => (
                  <Star
                    key={i}
                    className={
                      i < (card?.stampsCurrent ?? 0)
                        ? "h-7 w-7 fill-brand text-brand"
                        : "h-7 w-7 text-muted-foreground/25"
                    }
                  />
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-center text-sm">
                <div className="rounded-lg bg-muted p-3">
                  <div className="text-lg font-bold">{card?.rewardsAvailable ?? 0}</div>
                  <div className="text-xs text-muted-foreground">Premios disponibles</div>
                </div>
                <div className="rounded-lg bg-muted p-3">
                  <div className="text-lg font-bold">{card?.rewardsRedeemed ?? 0}</div>
                  <div className="text-xs text-muted-foreground">Premios canjeados</div>
                </div>
              </div>

              {rewards.filter((r) => r.status === "AVAILABLE").length > 0 && (
                <div className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-success/10 p-2 text-sm text-success">
                  <Gift className="h-4 w-4" /> ¡Tenés un corte gratis disponible!
                </div>
              )}
            </div>

            {/* Solicitar corte */}
            <div className="rounded-2xl border bg-card p-6 shadow-sm">
              <h2 className="font-semibold">Solicitar un corte</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Avisanos que querés cortarte y tu barbero lo confirma.
              </p>
              <RequestCutForm
                slug={slug}
                dni={dni}
                name={customer.name}
                lastName={customer.lastName}
                services={services.map((s) => ({ id: s.id, name: s.name }))}
              />
            </div>

            {/* Historial */}
            {visits.length > 0 && (
              <div className="rounded-2xl border bg-card p-6 shadow-sm">
                <h2 className="font-semibold">Últimos cortes</h2>
                <div className="mt-3 divide-y">
                  {visits.map((v) => (
                    <div key={v.id} className="flex items-center justify-between py-2 text-sm">
                      <span>{v.serviceNameSnapshot ?? "Corte"}</span>
                      <span className="text-muted-foreground">
                        {formatDate(v.date)} {v.isFree ? "· Gratis" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
