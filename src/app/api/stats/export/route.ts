import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/access";
import { toNumber } from "@/lib/utils";

function csvEscape(v: string | number): string {
  const s = String(v ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.tenantId) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");
  if (!from || !to) {
    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  }

  const range = {
    gte: new Date(from + "T00:00:00"),
    lte: new Date(to + "T23:59:59"),
  };

  const visits = await prisma.visit.findMany({
    where: { tenantId: user.tenantId, date: range },
    include: {
      customer: true,
      appointment: true,
      barber: { include: { user: true } },
    },
    orderBy: { date: "asc" },
  });

  const header = ["Fecha", "Cliente", "DNI", "Servicio", "Barbero", "Precio", "Tipo"];
  const rows = visits.map((v) => [
    v.date.toISOString().slice(0, 10),
    v.customer
      ? `${v.customer.name} ${v.customer.lastName}`
      : v.appointment?.guestName
        ? `${v.appointment.guestName} ${v.appointment.guestLastName ?? ""}`.trim()
        : "Invitado",
    v.customer?.dni ?? "",
    v.serviceNameSnapshot ?? "—",
    v.barber?.user ? `${v.barber.user.name} ${v.barber.user.lastName}` : "—",
    toNumber(v.price),
    v.isFree ? "Gratis" : "Pago",
  ]);

  const csv =
    [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";

  return new NextResponse("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="estadisticas-${from}_${to}.csv"`,
    },
  });
}
