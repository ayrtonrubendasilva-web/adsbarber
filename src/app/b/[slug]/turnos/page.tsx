import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { toNumber } from "@/lib/utils";
import { BookingForm } from "./booking-form";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (!tenant || tenant.status !== "ACTIVE") notFound();

  const [services, barbers] = await Promise.all([
    prisma.service.findMany({
      where: { tenantId: tenant.id, active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.barber.findMany({
      where: { tenantId: tenant.id, active: true },
      include: { user: { select: { name: true, lastName: true } } },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    }),
  ]);

  return (
    <BookingForm
      slug={slug}
      tenantName={tenant.name}
      logoUrl={tenant.logoUrl}
      modality={tenant.modality}
      services={services.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        price: toNumber(s.price),
        durationMin: s.durationMin,
      }))}
      barbers={barbers.map((b) => ({
        id: b.id,
        name: `${b.user?.name ?? ""} ${b.user?.lastName ?? ""}`.trim(),
      }))}
    />
  );
}
