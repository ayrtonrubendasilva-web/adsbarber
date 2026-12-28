"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CalendarDays,
  Clock,
  User,
  CheckCircle2,
} from "lucide-react";
import { getAvailableSlotsAction, bookAppointmentAction } from "@/lib/actions/public";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type Service = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  durationMin: number;
};

export function BookingForm({
  slug,
  tenantName,
  logoUrl,
  modality,
  services,
  barbers,
}: {
  slug: string;
  tenantName: string;
  logoUrl: string | null;
  modality: string;
  services: Service[];
  barbers: { id: string; name: string }[];
}) {
  const [service, setService] = useState<Service | null>(null);
  const [barberId, setBarberId] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [times, setTimes] = useState<string[]>([]);
  const [time, setTime] = useState("");
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dni, setDni] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function loadTimes(d: string, bId: string | null) {
    if (!service || !d) return;
    setLoadingTimes(true);
    const r = await getAvailableSlotsAction({
      slug,
      serviceId: service.id,
      barberId: bId ?? undefined,
      date: d,
    });
    setLoadingTimes(false);
    if (r.ok) {
      setTimes(r.data?.times ?? []);
      setTime("");
    } else {
      setTimes([]);
      toast.error(r.error ?? "Error");
    }
  }

  async function submit() {
    if (!service || !date || !time) return;
    setSubmitting(true);
    const r = await bookAppointmentAction({
      slug,
      serviceId: service.id,
      barberId: barberId ?? undefined,
      date,
      time,
      name,
      lastName,
      dni,
      whatsapp: whatsapp || undefined,
    });
    setSubmitting(false);
    if (r.ok) {
      setDone(true);
    } else {
      toast.error(r.error ?? "Error al reservar");
      // refrescar disponibilidad ante conflicto
      loadTimes(date, barberId);
    }
  }

  if (done) {
    return (
      <PublicShell slug={slug} tenantName={tenantName} logoUrl={logoUrl}>
        <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-2xl font-bold">¡Turno reservado!</h1>
          <p className="mt-2 text-muted-foreground">
            {name}, reservaste <span className="font-medium text-foreground">{service?.name}</span> el{" "}
            <span className="font-medium text-foreground">{date}</span> a las{" "}
            <span className="font-medium text-foreground">{time}</span>.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Te esperamos en {tenantName}.
          </p>
          <div className="mt-6 flex gap-3">
            <Button asChild variant="outline">
              <Link href={`/b/${slug}`}>Volver al inicio</Link>
            </Button>
            <Button onClick={() => setDone(false)}>Nueva reserva</Button>
          </div>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell slug={slug} tenantName={tenantName} logoUrl={logoUrl}>
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-bold">Reservar turno</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Completá los pasos para agendar tu visita.
        </p>

        {/* Paso 1: servicio */}
        <StepLabel n={1} label="Elegí un servicio" />
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setService(s);
                setTime("");
                setTimes([]);
              }}
              className={cn(
                "rounded-xl border p-4 text-left transition-colors",
                service?.id === s.id
                  ? "border-brand bg-brand/10"
                  : "hover:bg-accent",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{s.name}</span>
                <span className="font-semibold text-brand">{formatCurrency(s.price)}</span>
              </div>
              {s.description && (
                <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">{s.durationMin} min</p>
            </button>
          ))}
        </div>

        {/* Paso 2: barbero (múltiple) */}
        {service && modality === "MULTIPLE" && (
          <>
            <StepLabel n={2} label="Elegí un barbero" />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setBarberId(null);
                  loadTimes(date, null);
                }}
                className={cn(
                  "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                  barberId === null ? "border-brand bg-brand/10" : "hover:bg-accent",
                )}
              >
                Cualquier barbero
              </button>
              {barbers.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setBarberId(b.id);
                    loadTimes(date, b.id);
                  }}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    barberId === b.id ? "border-brand bg-brand/10" : "hover:bg-accent",
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </>
        )}

        {/* Paso 3: fecha y hora */}
        {service && (modality !== "MULTIPLE" || barberId !== undefined) && (
          <>
            <StepLabel n={modality === "MULTIPLE" ? 3 : 2} label="Elegí fecha y hora" />
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Fecha</Label>
                <Input
                  type="date"
                  value={date}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => {
                    setDate(e.target.value);
                    loadTimes(e.target.value, barberId);
                  }}
                />
              </div>
              {date && (
                <div className="space-y-2">
                  <Label>Horarios disponibles</Label>
                  {loadingTimes ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Spinner /> Buscando horarios…
                    </div>
                  ) : times.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                      No hay horarios disponibles para esta fecha.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {times.map((t) => (
                        <button
                          key={t}
                          onClick={() => setTime(t)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                            time === t ? "border-brand bg-brand text-brand-foreground" : "hover:bg-accent",
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* Paso 4: datos */}
        {time && (
          <>
            <StepLabel n={modality === "MULTIPLE" ? 4 : 3} label="Tus datos" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Nombre</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Apellido</Label>
                <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>DNI</Label>
                <Input value={dni} onChange={(e) => setDni(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>WhatsApp</Label>
                <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
              </div>
            </div>

            <div className="mt-6 rounded-xl border bg-card p-4">
              <div className="text-sm font-medium">Resumen</div>
              <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                <div>Servicio: <span className="text-foreground">{service?.name}</span></div>
                <div>Fecha: <span className="text-foreground">{date}</span> a las <span className="text-foreground">{time}</span></div>
                {barberId && (
                  <div>Barbero: <span className="text-foreground">{barbers.find((b) => b.id === barberId)?.name}</span></div>
                )}
              </div>
            </div>

            <Button
              className="mt-4 w-full"
              size="lg"
              disabled={submitting || !name || !lastName || !dni}
              onClick={submit}
            >
              {submitting ? <Spinner /> : <Check className="h-4 w-4" />} Confirmar reserva
            </Button>
          </>
        )}
      </div>
    </PublicShell>
  );
}

function StepLabel({ n, label }: { n: number; label: string }) {
  return (
    <div className="mb-2 mt-6 flex items-center gap-2">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground">
        {n}
      </span>
      <span className="text-sm font-semibold">{label}</span>
    </div>
  );
}

function PublicShell({
  slug,
  tenantName,
  logoUrl,
  children,
}: {
  slug: string;
  tenantName: string;
  logoUrl: string | null;
  children: React.ReactNode;
}) {
  return (
    <main className="brand-texture min-h-screen">
      <header className="border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt={tenantName} className="h-8 w-8 rounded-lg object-cover" />
            ) : (
              <CalendarDays className="h-6 w-6 text-brand" />
            )}
            <span className="font-semibold">{tenantName}</span>
          </div>
          <Link href={`/b/${slug}`} className="text-sm text-muted-foreground hover:underline">
            Inicio
          </Link>
        </div>
      </header>
      <div className="px-6 py-8">{children}</div>
    </main>
  );
}
