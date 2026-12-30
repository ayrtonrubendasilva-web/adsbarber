"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type {
  ServiceRequestStatus,
  ServiceRequestType,
} from "@prisma/client";
import {
  UserPlus,
  Search,
  CalendarDays,
  Footprints,
  Star,
  Gift,
  LogOut,
  ChevronLeft,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Eye,
  Scissors,
  ArrowRight,
} from "lucide-react";
import {
  registerPublicCustomerAction,
  loginPublicCustomerAction,
  logoutPublicCustomerAction,
  getStampReceiptAction,
  createStampRequestAction,
} from "@/lib/actions/public";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { StampReceiptCard } from "@/components/stamp-receipt";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SERVICE_REQUEST_STATUS,
  SERVICE_REQUEST_STATUS_BADGE,
} from "@/lib/constants";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export type PublicAppointmentState =
  | "SELECTABLE"
  | "PENDING_REQUEST"
  | "CREDITED"
  | "REJECTED"
  | "CANCELLED"
  | "NO_SHOW";

export type PublicAppointment = {
  id: string;
  code: string;
  serviceId: string;
  serviceName: string;
  barberName: string | null;
  price: number;
  startsAt: string;
  state: PublicAppointmentState;
  /** true si el turno se cargó solo con nombre y apellido (sin DNI). */
  isGuest?: boolean;
  guestName?: string | null;
  /** true si el nombre cargado coincide con el del cliente identificado. */
  nameMatches?: boolean;
};

export type PublicRequest = {
  id: string;
  type: ServiceRequestType;
  status: ServiceRequestStatus;
  serviceName: string;
  barberName: string | null;
  dateTime: string;
  price: number;
  appointmentCode: string | null;
  notes: string | null;
  rejectionReason: string | null;
  createdAt: string;
};

type ReceiptData = {
  tenantName: string;
  type: ServiceRequestType;
  appointmentId: string | null;
  appointmentCode: string | null;
  customerName: string;
  customerLastName: string;
  dni: string;
  guestName: string | null;
  serviceId: string;
  serviceName: string;
  barberId: string | null;
  barberName: string | null;
  dateTime: string;
  price: number;
  discount: number;
  total: number;
  attentionLabel: string;
  notes: string | null;
};

const APPT_STATE_LABEL: Record<PublicAppointmentState, string> = {
  SELECTABLE: "Turno reservado",
  PENDING_REQUEST: "Solicitud de sello pendiente",
  CREDITED: "Sello acreditado",
  REJECTED: "Solicitud rechazada",
  CANCELLED: "Turno cancelado",
  NO_SHOW: "Turno ausente",
};

const APPT_STATE_BADGE: Record<
  PublicAppointmentState,
  "brand" | "warning" | "success" | "destructive" | "muted" | "secondary"
> = {
  SELECTABLE: "brand",
  PENDING_REQUEST: "warning",
  CREDITED: "success",
  REJECTED: "destructive",
  CANCELLED: "muted",
  NO_SHOW: "secondary",
};

/** Entrada a la tarjeta: ingresar con DNI o registrarse (solo esta barbería). */
export function FidelityEntry({ slug }: { slug: string }) {
  const [mode, setMode] = useState<"existing" | "new">("existing");

  return (
    <div>
      <div className="mx-auto grid max-w-sm grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMode("existing")}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "existing"
              ? "border-brand bg-brand/10 text-brand"
              : "hover:bg-accent",
          )}
        >
          <Search className="h-4 w-4" /> Ya soy cliente
        </button>
        <button
          type="button"
          onClick={() => setMode("new")}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "new"
              ? "border-brand bg-brand/10 text-brand"
              : "hover:bg-accent",
          )}
        >
          <UserPlus className="h-4 w-4" /> Registrarme
        </button>
      </div>

      <div className="mx-auto mt-5 max-w-sm">
        {mode === "existing" ? (
          <LoginForm slug={slug} />
        ) : (
          <RegisterForm slug={slug} />
        )}
      </div>
    </div>
  );
}

export function LoginForm({ slug }: { slug: string }) {
  const router = useRouter();
  const [dni, setDni] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (dni.trim().length < 4) {
      setError("Ingresá tu DNI.");
      return;
    }
    setBusy(true);
    const r = await loginPublicCustomerAction({ slug, dni: dni.trim() });
    setBusy(false);
    if (r.ok) {
      toast.success("¡Bienvenido! Ingresaste a tu tarjeta.");
      router.refresh();
    } else {
      setError(r.error);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-center text-sm text-muted-foreground">
        Ingresá tu DNI para ver tus sellos, premios y solicitar sellos.
      </p>
      <div className="space-y-2">
        <Label htmlFor="login-dni">DNI</Label>
        <Input
          id="login-dni"
          inputMode="numeric"
          autoComplete="off"
          value={dni}
          onChange={(e) => setDni(e.target.value)}
          placeholder="Tu número de DNI"
          className="h-12 text-base"
        />
      </div>
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
        {busy ? <Spinner /> : <Search className="h-4 w-4" />} Ingresar
      </Button>
    </form>
  );
}

export function RegisterForm({
  slug,
  defaultDni = "",
}: {
  slug: string;
  defaultDni?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dni, setDni] = useState(defaultDni);
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2 || lastName.trim().length < 2 || dni.trim().length < 4) {
      setError("Completá nombre, apellido y DNI.");
      return;
    }
    setBusy(true);
    const r = await registerPublicCustomerAction({
      slug,
      name: name.trim(),
      lastName: lastName.trim(),
      dni: dni.trim(),
      whatsapp: whatsapp.trim() || undefined,
    });
    setBusy(false);
    if (r.ok) {
      toast.success("¡Registro completo! Ya estás identificado.");
      router.refresh();
    } else {
      setError(r.error);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-center text-sm text-muted-foreground">
        Completá tus datos para empezar a sumar sellos en esta barbería.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="reg-name">Nombre</Label>
          <Input
            id="reg-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="reg-lastname">Apellido</Label>
          <Input
            id="reg-lastname"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="h-12 text-base"
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="reg-dni">DNI</Label>
          <Input
            id="reg-dni"
            inputMode="numeric"
            value={dni}
            onChange={(e) => setDni(e.target.value)}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="reg-wa">WhatsApp (opcional)</Label>
          <Input
            id="reg-wa"
            inputMode="tel"
            placeholder="Ej.: 11 2345-6789"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className="h-12 text-base"
          />
        </div>
      </div>
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
        {busy ? <Spinner /> : <UserPlus className="h-4 w-4" />} Registrarme
      </Button>
    </form>
  );
}

type Step = "choose" | "appointments" | "walkin" | "receipt" | "sent";

export function FidelityPortal({
  slug,
  tenantName,
  customer,
  card,
  stampsPer,
  services,
  barbers,
  appointments,
  guestAppointments,
  requests,
  visits,
}: {
  slug: string;
  tenantName: string;
  customer: { name: string; lastName: string; dni: string };
  card: {
    stampsCurrent: number;
    rewardsAvailable: number;
    rewardsRedeemed: number;
    totalStamps: number;
  };
  stampsPer: number;
  services: { id: string; name: string; price: number }[];
  barbers: { id: string; name: string }[];
  appointments: PublicAppointment[];
  guestAppointments: PublicAppointment[];
  requests: PublicRequest[];
  visits: { id: string; serviceName: string; date: string; isFree: boolean }[];
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("choose");
  const [type, setType] = useState<ServiceRequestType | null>(null);
  const [apptId, setApptId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [busy, setBusy] = useState<"preview" | "create" | "logout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewRequest, setViewRequest] = useState<PublicRequest | null>(null);

  const selectable = appointments.filter((a) => a.state === "SELECTABLE");
  const hasAnyAppointment =
    appointments.length > 0 || guestAppointments.length > 0;
  const hasSelectable =
    selectable.length > 0 || guestAppointments.length > 0;
  const selectedService = services.find((s) => s.id === serviceId) ?? null;

  function resetFlow() {
    setStep("choose");
    setType(null);
    setApptId("");
    setServiceId("");
    setBarberId("");
    setReceipt(null);
    setError(null);
  }

  function buildInput():
    | {
        slug: string;
        type: ServiceRequestType;
        appointmentId?: string;
        serviceId?: string;
        barberId?: string;
      }
    | null {
    if (type === "WITH_APPOINTMENT") {
      if (!apptId) return null;
      return { slug, type, appointmentId: apptId };
    }
    if (type === "WALK_IN") {
      if (!serviceId || !barberId) return null;
      return { slug, type, serviceId, barberId };
    }
    return null;
  }

  async function preview() {
    const input = buildInput();
    if (!input) {
      setError("Completá los datos para ver el comprobante.");
      return;
    }
    setError(null);
    setBusy("preview");
    const r = await getStampReceiptAction(input);
    setBusy(null);
    if (r.ok && r.data) {
      setReceipt(r.data as ReceiptData);
      setStep("receipt");
    } else {
      const msg = r.ok ? "No se pudo generar el comprobante." : r.error;
      setError(msg);
      toast.error(msg);
      router.refresh();
    }
  }

  async function confirmRequest() {
    const input = buildInput();
    if (!input) return;
    setError(null);
    setBusy("create");
    const r = await createStampRequestAction(input);
    setBusy(null);
    if (r.ok && r.data) {
      setReceipt(r.data.receipt as ReceiptData);
      setStep("sent");
      toast.success("Solicitud enviada. Tu barbero debe confirmarla.");
      router.refresh();
    } else {
      const msg = r.ok ? "No se pudo enviar la solicitud." : r.error;
      setError(msg);
      toast.error(msg);
      router.refresh();
    }
  }

  async function logout() {
    setBusy("logout");
    const r = await logoutPublicCustomerAction(slug);
    setBusy(null);
    if (r.ok) {
      resetFlow();
      router.refresh();
    } else toast.error(r.error);
  }

  function requestToReceipt(r: PublicRequest): ReceiptData {
    return {
      tenantName,
      type: r.type,
      appointmentId: null,
      appointmentCode: r.appointmentCode,
      customerName: customer.name,
      customerLastName: customer.lastName,
      dni: customer.dni,
      guestName: null,
      serviceId: "",
      serviceName: r.serviceName,
      barberId: null,
      barberName: r.barberName,
      dateTime: r.dateTime,
      price: r.price,
      discount: 0,
      total: r.price,
      attentionLabel:
        r.type === "WALK_IN"
          ? "Atención por orden de llegada — Sin turno previo"
          : "Tenía turno agendado",
      notes: r.notes,
    };
  }

  function renderAppointmentCard(a: PublicAppointment) {
    const canSelect = a.state === "SELECTABLE";
    const selected = apptId === a.id;
    return (
      <button
        key={a.id}
        type="button"
        disabled={!canSelect}
        onClick={() => canSelect && setApptId(a.id)}
        className={cn(
          "w-full rounded-xl border p-4 text-left transition-all",
          canSelect
            ? selected
              ? "border-brand bg-brand/10 ring-2 ring-brand/40"
              : "border-border bg-background hover:border-brand/50 hover:bg-brand/5"
            : "cursor-not-allowed border-border bg-muted/40 opacity-70",
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-semibold">
              <Scissors className="h-4 w-4 shrink-0 text-brand" />
              <span className="min-w-0 break-words">{a.serviceName}</span>
            </div>
            {a.isGuest && (
              <div className="mt-1.5 rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning">
                Cargado sin DNI a nombre de:{" "}
                <span className="font-semibold">
                  {a.guestName ?? "Sin nombre"}
                </span>
              </div>
            )}
            <div className="mt-1.5 space-y-0.5 text-sm text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatDateTime(a.startsAt)}
              </div>
              <div>Barbero: {a.barberName ?? "A confirmar"}</div>
              <div>Turno #{a.code}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-col sm:items-end">
            {a.nameMatches && (
              <Badge variant="success">Coincide con tu nombre</Badge>
            )}
            <Badge variant={APPT_STATE_BADGE[a.state]}>
              {APPT_STATE_LABEL[a.state]}
            </Badge>
            <span className="text-sm font-semibold sm:mt-0.5">
              {formatCurrency(a.price)}
            </span>
            {canSelect && (
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border-2",
                  selected
                    ? "border-brand bg-brand text-white"
                    : "border-muted-foreground/40",
                )}
              >
                {selected && <CheckCircle2 className="h-4 w-4" />}
              </span>
            )}
          </div>
        </div>
      </button>
    );
  }

  return (
    <div className="space-y-5">
      {/* Tarjeta del cliente */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground">Cliente</div>
            <div className="truncate text-base font-semibold leading-tight sm:text-lg">
              {customer.name} {customer.lastName}
            </div>
            <div className="text-xs text-muted-foreground">DNI {customer.dni}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Sellos</div>
              <div className="text-2xl font-bold leading-none">
                {card.stampsCurrent}
                <span className="text-base text-muted-foreground">
                  /{stampsPer}
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              disabled={busy === "logout"}
              title="Salir de esta barbería"
              aria-label="Salir de esta barbería"
            >
              {busy === "logout" ? <Spinner /> : <LogOut className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          {Array.from({ length: stampsPer }).map((_, i) => (
            <Star
              key={i}
              className={
                i < card.stampsCurrent
                  ? "h-6 w-6 fill-brand text-brand sm:h-7 sm:w-7"
                  : "h-6 w-6 text-muted-foreground/25 sm:h-7 sm:w-7"
              }
            />
          ))}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1.5 text-center text-sm sm:gap-2">
          <div className="rounded-xl bg-muted p-2 sm:p-2.5">
            <div className="text-base font-bold sm:text-lg">{card.rewardsAvailable}</div>
            <div className="text-[10px] leading-tight text-muted-foreground sm:text-[11px]">Premios disponibles</div>
          </div>
          <div className="rounded-xl bg-muted p-2 sm:p-2.5">
            <div className="text-base font-bold sm:text-lg">{card.rewardsRedeemed}</div>
            <div className="text-[10px] leading-tight text-muted-foreground sm:text-[11px]">Premios canjeados</div>
          </div>
          <div className="rounded-xl bg-muted p-2 sm:p-2.5">
            <div className="text-base font-bold sm:text-lg">{card.totalStamps}</div>
            <div className="text-[10px] leading-tight text-muted-foreground sm:text-[11px]">Sellos totales</div>
          </div>
        </div>

        {card.rewardsAvailable > 0 && (
          <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-success/10 p-2.5 text-sm font-medium text-success">
            <Gift className="h-4 w-4" /> ¡Tenés un corte gratis disponible!
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      {/* Flujo principal */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        {step === "choose" && (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-xl font-bold leading-snug">
                ¿Tenías un turno agendado o llegaste por orden de llegada?
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Elegí la opción que corresponda a tu atención de hoy para
                solicitar tu sello.
              </p>
            </div>
            <div className="grid gap-3">
              <Button
                size="lg"
                className="h-auto min-h-16 w-full justify-start gap-3 whitespace-normal rounded-2xl px-4 py-3 text-left text-base font-semibold sm:px-5"
                onClick={() => {
                  setType("WITH_APPOINTMENT");
                  setApptId("");
                  setError(null);
                  setStep("appointments");
                }}
              >
                <CalendarDays className="h-6 w-6 shrink-0" />
                <span>
                  Tenía turno agendado
                  <span className="block text-xs font-normal opacity-80">
                    Reservé un turno con anticipación
                  </span>
                </span>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-auto min-h-16 w-full justify-start gap-3 whitespace-normal rounded-2xl border-brand/40 px-4 py-3 text-left text-base font-semibold hover:bg-brand/10 sm:px-5"
                onClick={() => {
                  setType("WALK_IN");
                  setServiceId("");
                  setBarberId("");
                  setError(null);
                  setStep("walkin");
                }}
              >
                <Footprints className="h-6 w-6 shrink-0 text-brand" />
                <span>
                  Llegué por orden de llegada
                  <span className="block text-xs font-normal text-muted-foreground">
                    Sin turno previo
                  </span>
                </span>
              </Button>
            </div>
          </div>
        )}

        {step === "appointments" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFlow}
                className="-ml-2"
              >
                <ChevronLeft className="h-4 w-4" /> Volver
              </Button>
              <h2 className="text-lg font-bold">Elegí tu turno</h2>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm font-medium text-warning">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                Si no estás seguro de qué turno seleccionar, consultá con tu
                barbero antes de continuar.
              </span>
            </div>

            {!hasAnyAppointment ? (
              <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                No tenés turnos registrados para hoy en esta barbería. Si te
                atendiste sin turno, volvé y elegí &ldquo;Llegué por orden de
                llegada&rdquo;.
              </div>
            ) : (
              <>
                {!hasSelectable && (
                  <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                    No tenés turnos pendientes para acreditar. Si ya te
                    atendiste, pedile a tu barbero que registre tu corte.
                  </p>
                )}

                {appointments.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-semibold">
                      Mis turnos de hoy
                    </h3>
                    {appointments.map((a) => renderAppointmentCard(a))}
                  </div>
                )}

                {guestAppointments.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-semibold">
                      Turnos de hoy cargados sin DNI
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Estos turnos se cargaron solo con nombre y apellido. Si
                      alguno es tuyo, elegilo: cuando tu barbero confirme el
                      servicio, el turno queda vinculado a tu ficha.
                    </p>
                    {guestAppointments.map((a) => renderAppointmentCard(a))}
                  </div>
                )}
              </>
            )}

            <Button
              size="lg"
              className="h-14 w-full text-base font-semibold"
              disabled={!apptId || busy === "preview"}
              onClick={preview}
            >
              {busy === "preview" ? <Spinner /> : null} Ver comprobante{" "}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {step === "walkin" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFlow}
                className="-ml-2"
              >
                <ChevronLeft className="h-4 w-4" /> Volver
              </Button>
              <h2 className="text-lg font-bold">Atención sin turno</h2>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-brand/10 px-4 py-3 text-sm font-semibold text-brand">
              <Footprints className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Atención por orden de llegada — Sin turno previo.</span>
            </div>

            {services.length === 0 || barbers.length === 0 ? (
              <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                La barbería no tiene servicios o barberos disponibles en este
                momento. Consultá con tu barbero.
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>¿Qué servicio te realizaste?</Label>
                  <Select value={serviceId} onValueChange={setServiceId}>
                    <SelectTrigger className="h-12 text-base">
                      <SelectValue placeholder="Seleccionar servicio" />
                    </SelectTrigger>
                    <SelectContent>
                      {services.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} · {formatCurrency(s.price)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedService && (
                    <p className="text-xs text-muted-foreground">
                      Precio de referencia: {formatCurrency(selectedService.price)}.
                      El barbero validará los datos antes de acreditar el sello.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>¿Qué barbero te atendió?</Label>
                  <Select value={barberId} onValueChange={setBarberId}>
                    <SelectTrigger className="h-12 text-base">
                      <SelectValue placeholder="Seleccionar barbero" />
                    </SelectTrigger>
                    <SelectContent>
                      {barbers.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            <Button
              size="lg"
              className="h-14 w-full text-base font-semibold"
              disabled={!serviceId || !barberId || busy === "preview"}
              onClick={preview}
            >
              {busy === "preview" ? <Spinner /> : null} Ver comprobante{" "}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {step === "receipt" && receipt && (
          <div className="space-y-4">
            <h2 className="text-center text-lg font-bold">
              Revisá tu comprobante
            </h2>
            <StampReceiptCard receipt={receipt} />

            <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm font-medium text-warning">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                Consultá con tu barbero si los datos del servicio son correctos
                antes de solicitar tu sello de fidelización.
              </span>
            </div>

            <div className="grid gap-2.5">
              <Button
                size="lg"
                className="h-14 w-full text-base font-semibold"
                onClick={confirmRequest}
                disabled={busy === "create"}
              >
                {busy === "create" ? <Spinner /> : <CheckCircle2 className="h-5 w-5" />}
                Confirmar y solicitar sello
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-13 w-full text-base"
                onClick={() => {
                  setError(null);
                  setReceipt(null);
                  setStep(type === "WITH_APPOINTMENT" ? "appointments" : "walkin");
                }}
                disabled={busy === "create"}
              >
                Cancelar
              </Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Confirmar el comprobante no acredita el sello: tu barbero debe
              validar el servicio en el panel.
            </p>
          </div>
        )}

        {step === "sent" && receipt && (
          <div className="space-y-4">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-bold">¡Solicitud enviada!</h2>
              <div className="mt-2">
                <Badge variant="warning">Solicitud de sello pendiente</Badge>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Mostrale este comprobante a tu barbero para que valide el
                servicio y acredite tu sello. El sello se suma solo cuando el
                barbero lo confirma.
              </p>
            </div>
            <StampReceiptCard receipt={receipt} />
            <Button
              size="lg"
              variant="outline"
              className="h-13 w-full text-base"
              onClick={() => {
                resetFlow();
                router.refresh();
              }}
            >
              Volver a mi tarjeta
            </Button>
          </div>
        )}
      </div>

      {/* Mis solicitudes recientes */}
      {requests.length > 0 && (
        <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="font-semibold">Mis solicitudes recientes</h2>
          <div className="mt-3 divide-y">
            {requests.map((r) => (
              <div key={r.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{r.serviceName}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateTime(r.dateTime)}
                      {r.barberName ? ` · ${r.barberName}` : ""}
                      {r.appointmentCode ? ` · Turno #${r.appointmentCode}` : ""}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {r.type === "WALK_IN"
                        ? "Atención por orden de llegada — Sin turno previo"
                        : "Tenía turno agendado"}
                    </div>
                    {r.status === "REJECTED" && (
                      <div className="mt-1.5 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                        {r.rejectionReason
                          ? `Motivo del rechazo: ${r.rejectionReason}`
                          : "La barbería rechazó la solicitud. No se acreditó ningún sello."}
                      </div>
                    )}
                    {r.status === "PENDING" && (
                      <div className="mt-1.5 text-xs text-warning">
                        Esperando que tu barbero confirme el servicio.
                      </div>
                    )}
                  </div>
                  <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
                    <Badge variant={SERVICE_REQUEST_STATUS_BADGE[r.status]}>
                      {SERVICE_REQUEST_STATUS[r.status]}
                    </Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setViewRequest(r)}
                    >
                      <Eye className="h-4 w-4" /> Ver comprobante
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Últimos cortes */}
      {visits.length > 0 && (
        <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="font-semibold">Últimos cortes</h2>
          <div className="mt-3 divide-y">
            {visits.map((v) => (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2 text-sm"
              >
                <span className="min-w-0 break-words">{v.serviceName}</span>
                <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">
                  {formatDate(v.date)} {v.isFree ? "· Gratis" : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Comprobante de una solicitud anterior */}
      <Dialog
        open={!!viewRequest}
        onOpenChange={(o) => !o && setViewRequest(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Comprobante de servicio</DialogTitle>
            <DialogDescription>
              {viewRequest ? SERVICE_REQUEST_STATUS[viewRequest.status] : ""}
            </DialogDescription>
          </DialogHeader>
          {viewRequest && (
            <>
              <StampReceiptCard
                receipt={requestToReceipt(viewRequest)}
                className="shadow-none"
              />
              {viewRequest.status === "REJECTED" && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {viewRequest.rejectionReason
                    ? `Motivo del rechazo: ${viewRequest.rejectionReason}`
                    : "La barbería rechazó la solicitud. No se acreditó ningún sello."}
                </p>
              )}
            </>
          )}
          <Button variant="outline" onClick={() => setViewRequest(null)}>
            Cerrar
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
