import { notFound } from "next/navigation";
import Link from "next/link";
import { CreditCard, MapPin, Phone } from "lucide-react";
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
    <main className="brand-texture flex min-h-dvh flex-col pb-safe">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex min-w-0 items-center gap-3">
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <Logo size="md" showText={false} />
          )}
          <span className="truncate text-lg font-bold sm:text-xl">
            {tenant.name}
          </span>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-8 text-center sm:px-6 sm:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
          {tenant.name}
        </h1>
        <p className="mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
          Consultá tu tarjeta de fidelización, sumá sellos y canjeá premios.
        </p>

        <Card className="mt-7 w-full max-w-sm transition-shadow hover:shadow-md sm:mt-8">
          <CardContent className="flex flex-col items-center gap-3 p-5 sm:p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand/15 text-brand">
              <CreditCard className="h-6 w-6" />
            </div>
            <h2 className="font-semibold">Mi tarjeta</h2>
            <p className="text-sm text-muted-foreground">
              Sellos y premios de fidelización.
            </p>
            <Button asChild className="mt-2 h-11 w-full text-base">
              <Link href={`/b/${slug}/fidelizacion`}>Ver mi tarjeta</Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <footer className="border-t py-5 sm:py-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 text-sm text-muted-foreground sm:px-6">
          {tenant.address && (
            <span className="flex items-center gap-1.5 text-center">
              <MapPin className="h-4 w-4 shrink-0" /> {tenant.address}
            </span>
          )}
          {tenant.phone && (
            <a
              href={`tel:${tenant.phone}`}
              className="flex items-center gap-1.5 hover:text-foreground hover:underline"
            >
              <Phone className="h-4 w-4 shrink-0" /> {tenant.phone}
            </a>
          )}
        </div>
      </footer>
    </main>
  );
}
