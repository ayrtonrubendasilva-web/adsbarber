import { ScrollText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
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
import { formatDateTime } from "@/lib/utils";

export default async function AuditPage() {
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      user: { select: { name: true, lastName: true, email: true } },
      tenant: { select: { name: true } },
    },
  });

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Auditoría"
        description="Registro de actividad de la plataforma."
        icon={ScrollText}
      />

      {logs.length === 0 ? (
        <EmptyState title="Sin registros" description="Todavía no hay actividad." />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table className="min-w-[820px]">
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Acción</TableHead>
                <TableHead>Entidad</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead>Barbería</TableHead>
                <TableHead>IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(l.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs">
                      {l.action}
                    </Badge>
                  </TableCell>
                  <TableCell>{l.entity}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {l.user ? `${l.user.name} ${l.user.lastName}` : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {l.tenant?.name ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{l.ip ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
