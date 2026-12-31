import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, toNumber } from "@/lib/utils";

const MONTH_NAMES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

export function argentinaYearMonth(reference: Date = new Date()): {
  year: number;
  month: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(reference);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month") };
}

export type RevenueRange = { gte: Date; lte?: Date; lt?: Date };

/** Ingresos de cortes pagos (sin premios) registrados en un rango de fechas. */
export async function getRevenueInRange(
  tenantId: string,
  range: RevenueRange,
): Promise<{ income: number; count: number }> {
  const agg = await prisma.visit.aggregate({
    where: { tenantId, isFree: false, date: range },
    _sum: { price: true },
    _count: { _all: true },
  });
  return {
    income: toNumber(agg._sum.price),
    count: agg._count._all,
  };
}

export type MonthlyRevenue = {
  key: string;
  year: number;
  month: number;
  label: string;
  income: number;
  count: number;
};

/**
 * Ingresos de los últimos `months` meses calendario (hora Argentina),
 * incluyendo meses sin movimientos en cero.
 */
export async function getMonthlyRevenue(
  tenantId: string,
  months = 12,
  reference: Date = new Date(),
): Promise<MonthlyRevenue[]> {
  const safeMonths = Math.max(1, Math.min(24, Math.trunc(months)));
  const current = argentinaYearMonth(reference);

  const monthList: Array<{ year: number; month: number }> = [];
  for (let i = safeMonths - 1; i >= 0; i -= 1) {
    const d = new Date(
      Date.UTC(current.year, current.month - 1 - i, 1, 12, 0, 0),
    );
    monthList.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
  }

  const first = monthList[0];
  // Argentina es UTC-3 todo el año: 00:00 ART = 03:00 UTC.
  const start = new Date(Date.UTC(first.year, first.month - 1, 1, 3, 0, 0));
  const end = new Date(Date.UTC(current.year, current.month, 1, 3, 0, 0));

  const rows = await prisma.visit.findMany({
    where: {
      tenantId,
      isFree: false,
      date: { gte: start, lt: end },
    },
    select: { date: true, price: true },
  });

  const buckets = new Map<string, { income: number; count: number }>();
  for (const row of rows) {
    const ym = argentinaYearMonth(row.date);
    const key = `${ym.year}-${String(ym.month).padStart(2, "0")}`;
    const bucket = buckets.get(key) ?? { income: 0, count: 0 };
    bucket.income += toNumber(row.price);
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  return monthList.map(({ year, month }) => {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const bucket = buckets.get(key);
    return {
      key,
      year,
      month,
      label: `${MONTH_NAMES[month - 1]} ${String(year).slice(-2)}`,
      income: Math.round((bucket?.income ?? 0) * 100) / 100,
      count: bucket?.count ?? 0,
    };
  });
}
