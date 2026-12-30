import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Prisma } from "@prisma/client";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Convierte un Decimal de Prisma (o número/string) a number seguro. */
export function toNumber(
  value: Prisma.Decimal | number | string | null | undefined,
): number {
  if (value == null) return 0;
  if (typeof value === "number") return value;
  return Number(value);
}

/** Formatea una cantidad como moneda (ARS por defecto). */
export function formatCurrency(
  value: Prisma.Decimal | number | string | null | undefined,
): string {
  const n = toNumber(value);
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
}

/** Convierte minutos desde medianoche a "HH:mm". */
export function minutesToTime(minutes: number | null | undefined): string {
  if (minutes == null) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Convierte "HH:mm" a minutos desde medianoche. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Zona horaria de referencia de la plataforma (Argentina, UTC-3 sin DST). */
export const APP_TIMEZONE = "America/Argentina/Buenos_Aires";

export function formatTime(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

/** Hora en formato 24h "HH:mm" en hora argentina (estable en servidor y cliente). */
export function formatTime24(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(date));
}

export function formatDate(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

export function formatDateTime(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

export function formatDayLong(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(date));
}

/**
 * Rango [inicio, fin) del día actual en hora argentina, como instantes UTC.
 * Argentina es UTC-3 todo el año: 00:00 ART = 03:00 UTC.
 */
export function argentinaDayRange(reference: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(reference);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  return {
    start: new Date(Date.UTC(year, month - 1, day, 3, 0, 0, 0)),
    end: new Date(Date.UTC(year, month - 1, day + 1, 3, 0, 0, 0)),
  };
}

export function initials(name: string, lastName?: string | null): string {
  const n = (name?.[0] ?? "").toUpperCase();
  const l = (lastName?.[0] ?? "").toUpperCase();
  return `${n}${l}`.trim() || "?";
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Fecha local → "YYYY-MM-DD". */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "YYYY-MM-DD" → Date local a medianoche. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Normaliza nombres para comparar (sin tildes, minúsculas, espacios simples). */
export function normalizePersonName(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Genera una URL de WhatsApp (wa.me) a partir de un teléfono guardado. */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  text?: string,
): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 6) return null;
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** Código corto y legible para turnos y solicitudes. */
export function shortCode(id: string): string {
  return id.slice(-6).toUpperCase();
}

/** Nombre visible de un turno: cliente vinculado o nombre suelto cargado en el turno. */
export function appointmentCustomerName(a: {
  customer?: { name: string; lastName: string } | null;
  guestName?: string | null;
  guestLastName?: string | null;
}): string {
  if (a.customer) return `${a.customer.name} ${a.customer.lastName}`;
  const guest = `${a.guestName ?? ""} ${a.guestLastName ?? ""}`.trim();
  return guest || "Sin nombre";
}
