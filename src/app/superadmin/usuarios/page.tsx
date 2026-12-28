import { Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
import { UsersClient } from "./users-client";

export default async function UsersPage() {
  const [users, tenants] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        tenant: { select: { id: true, name: true } },
      },
    }),
    prisma.tenant.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Usuarios"
        description="Administradores y barberos de la plataforma."
        icon={Users}
      />
      <UsersClient users={users} tenants={tenants} />
    </div>
  );
}
