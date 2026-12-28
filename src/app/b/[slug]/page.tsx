import { notFound } from "next/navigation";
import Link from "next/link";
import { CalendarDays, CreditCard, MapPin, Phone } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default async function PublicLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    include: { settings: true },
  });
  if (!tenant || tenant.status !== "ACTIVE") notFound();

  return (
    <main className="brand-texture flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-3">
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tenant.logoUrl} alt={tenant.name} className="h-10 w-10 rounded-lg object-cover" />
          ) : (
            <Logo size="md" showText={false} />
          )}
          <span className="text-xl font-bold">{tenant.name}</span>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{tenant.name}</h1>
        <p className="mt-3 max-w-md text-muted-foreground">
          Reservá tu turno online o consultá tu tarjeta de fidelización.
        </p>

        <div className="mt-8 grid w-full gap-4 sm:grid-cols-2">
          <Card className="transition-shadow hover:shadow-md">
            <CardContent className="flex flex-col items-center gap-3 p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand/15 text-brand">
                <CalendarDays className="h-6 w-6" />
              </div>
              <h2 className="font-semibold">Reservar turno</h2>
              <p className="text-sm text-muted-foreground">Elegí servicio y horario.</p>
              <Button asChild className="mt-2 w-full">
                <Link href={`/b/${slug}/turnos`}>Reservar</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="transition-shadow hover:shadow-md">
            <CardContent className="flex flex-col items-center gap-3 p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand/15 text-brand">
                <CreditCard className="h-6 w-6" />
              </div>
              <h2 className="font-semibold">Mi tarjeta</h2>
              <p className="text-sm text-muted-foreground">Sellos y premios de fidelización.</p>
              <Button asChild variant="outline" className="mt-2 w-full">
                <Link href={`/b/${slug}/fidelizacion`}>Ver tarjeta</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>

      <footer className="border-t py-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-4 px-6 text-sm text-muted-foreground">
          {tenant.address && (
            <span className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4" /> {tenant.address}
            </span>
          )}
          {tenant.phone && (
            <span className="flex items-center gap-1.5">
              <Phone className="h-4 w-4" /> {tenant.phone}
            </span>
          )}
        </div>
      </footer>
    </main>
  );
}
