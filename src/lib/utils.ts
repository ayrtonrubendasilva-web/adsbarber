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

export function formatTime(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

/** Hora local en formato 24h "HH:mm" (estable, sin AM/PM del locale). */
export function formatTime24(date: Date | string | number): string {
  const d = new Date(date);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatDate(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

export function formatDateTime(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

export function formatDayLong(date: Date | string | number): string {
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(date));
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
