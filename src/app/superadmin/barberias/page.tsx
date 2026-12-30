import Link from "next/link";
import { Building2, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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
import { TENANT_STATUS_LABELS, MODALITY_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { BarbershopActions } from "./barbershop-actions";

export default async function BarbershopsPage() {
  const tenants = await prisma.tenant.findMany({
    orderBy: { createdAt: "desc" },
    include: { adminUser: true },
  });

  const [customers, barbers, appointments] = await Promise.all([
    prisma.customer.groupBy({ by: ["tenantId"], _count: { _all: true } }),
    prisma.barber.groupBy({ by: ["tenantId"], _count: { _all: true } }),
    prisma.appointment.groupBy({ by: ["tenantId"], _count: { _all: true } }),
  ]);

  const countMap = (rows: Array<{ tenantId: string; _count: { _all: number } }>) =>
    new Map(rows.map((r) => [r.tenantId, r._count._all]));

  const cMap = countMap(customers);
  const bMap = countMap(barbers);
  const aMap = countMap(appointments);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Barberías"
        description="Gestioná los negocios de la plataforma."
        icon={Building2}
        actions={
          <Button asChild>
            <Link href="/superadmin/barberias/nueva">
              <Plus className="h-4 w-4" /> Nueva barbería
            </Link>
          </Button>
        }
      />

      {tenants.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Sin barberías"
          description="Creá la primera barbería para comenzar."
          action={
            <Button asChild>
              <Link href="/superadmin/barberias/nueva">Crear barbería</Link>
            </Button>
          }
        />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow>
                <TableHead>Barbería</TableHead>
                <TableHead>Modalidad</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Clientes</TableHead>
                <TableHead className="text-right">Barberos</TableHead>
                <TableHead className="text-right">Turnos</TableHead>
                <TableHead>Creada</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tenants.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <Link
                      href={`/superadmin/barberias/${t.id}`}
                      className="font-medium hover:underline"
                    >
                      {t.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      /b/{t.slug}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{MODALITY_LABELS[t.modality]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={t.status === "ACTIVE" ? "success" : "destructive"}
                    >
                      {TENANT_STATUS_LABELS[t.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{cMap.get(t.id) ?? 0}</TableCell>
                  <TableCell className="text-right">{bMap.get(t.id) ?? 0}</TableCell>
                  <TableCell className="text-right">{aMap.get(t.id) ?? 0}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(t.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <BarbershopActions
                      id={t.id}
                      slug={t.slug}
                      status={t.status}
                      modality={t.modality}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
