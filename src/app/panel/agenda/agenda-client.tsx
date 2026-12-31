"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarDays,
  Sun,
  Moon,
  ArrowLeft,
  X,
  UserX,
  Pencil,
  Trash2,
  Scissors,
  Footprints,
  UserCheck,
} from "lucide-react";
import type { AppointmentStatus } from "@prisma/client";
import { cn, formatTime24, toDateKey } from "@/lib/utils";
import { APPOINTMENT_STATUS, APPOINTMENT_STATUS_BADGE } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createAppointmentAction,
  deleteAppointmentAction,
  rescheduleAppointmentAction,
  setAppointmentStatusAction,
  completeAppointmentAction,
  getAgendaSlotsAction,
  getDayFreeSlotsAction,
  checkAppointmentTimeAction,
} from "@/lib/actions/appointments";
import { registerWalkInCutAction } from "@/lib/actions/cuts";

type FreeSlotDto = { startsAt: string; endsAt: string; barberId: string };

function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Fecha larga local, p. ej. "lunes, 28 de diciembre". */
function formatLongDate(key: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(key + "T00:00:00"));
}

/** Fecha corta local, p. ej. "lun, 28 dic". */
function formatShortDate(key: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(key + "T00:00:00"));
}

/** Hora de fin sumando la duración a la hora de inicio (para el resumen). */
function endTimeLabel(date: string, time: string, durationMin: number): string {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(date + "T00:00:00");
  d.setHours(h || 0, (m || 0) + (Number.isFinite(durationMin) ? durationMin : 0), 0, 0);
  return formatTime24(d);
}

type Appt = {
  id: string;
  customerId: string | null;
  customerDni: string | null;
  isGuest: boolean;
  customerName: string;
  serviceId: string;
  serviceName: string;
  barberId: string;
  barberName: string;
  startsAt: string;
  endsAt: string;
  price: number;
  durationMin: number;
  status: AppointmentStatus;
  source: string;
  notes: string | null;
};

type AgendaData = {
  view: "day" | "week" | "month";
  date: string;
  modality: string;
  isAdmin: boolean;
  barberScopeId: string | null;
  loyaltyEnabled: boolean;
  defaultDurationMin: number;
  appointments: Appt[];
  barbers: { id: string; name: string; active: boolean; isPrimary: boolean }[];
  services: { id: string; name: string; durationMin: number; price: number }[];
  customers: { id: string; name: string; dni: string }[];
};

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const STATUS_ORDER: AppointmentStatus[] = [
  "PENDING",
  "COMPLETED",
  "NO_SHOW",
  "CANCELLED",
];

export function AgendaClient({ data }: { data: AgendaData }) {
  const router = useRouter();
  const [barberFilter, setBarberFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<Appt | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Appt | null>(null);
  const [busy, setBusy] = useState(false);
  const [calendarVersion, setCalendarVersion] = useState(0);

  const filtered = useMemo(() => {
    return data.appointments.filter(
      (a) =>
        (barberFilter === "all" || a.barberId === barberFilter) &&
        (statusFilter === "all" || a.status === statusFilter),
    );
  }, [data.appointments, barberFilter, statusFilter]);

  // Fuerza el remontaje de la vista de día al cambiar de filtro/fecha.
  const dayViewKey = `${data.date}-${barberFilter}-${statusFilter}-${calendarVersion}`;

  function handleCreated(date: string) {
    setCreateOpen(false);
    if (data.view !== "day" || data.date !== date) {
      router.push(`/panel/agenda?view=day&date=${date}`);
    } else {
      setCalendarVersion((v) => v + 1);
      router.refresh();
    }
  }

  function navigate(view: string, date: string) {
    router.push(`/panel/agenda?view=${view}&date=${date}`);
  }

  function shiftDate(days: number) {
    const d = new Date(data.date + "T00:00:00");
    if (data.view === "month") {
      d.setMonth(d.getMonth() + days);
    } else {
      d.setDate(d.getDate() + days * (data.view === "week" ? 7 : 1));
    }
    navigate(data.view, toDateKey(d));
  }

  async function act(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (r.ok) {
      toast.success("Listo");
      setSelected(null);
      setEditOpen(false);
      setFinishOpen(false);
      setCalendarVersion((v) => v + 1);
      router.refresh();
    } else {
      toast.error(r.error ?? "Error");
    }
  }

  const viewTitle = useMemo(() => {
    const d = new Date(data.date + "T00:00:00");
    if (data.view === "day") {
      return new Intl.DateTimeFormat("es-AR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(d);
    }
    if (data.view === "week") {
      return `Semana del ${d.getDate()}/${d.getMonth() + 1}`;
    }
    return new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(d);
  }, [data.view, data.date]);

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Agenda</h1>
          <span className="text-sm text-muted-foreground capitalize">{viewTitle}</span>
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <Button variant="outline" size="sm" onClick={() => shiftDate(-1)} aria-label="Día anterior">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate(data.view, toDateKey(new Date()))}>
            Hoy
          </Button>
          <Button variant="outline" size="sm" onClick={() => shiftDate(1)} aria-label="Día siguiente">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Controles */}
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border p-1">
            {(["day", "week", "month"] as const).map((v) => (
              <button
                key={v}
                onClick={() => navigate(v, data.date)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors sm:py-1",
                  data.view === v
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent",
                )}
              >
                {v === "day" ? "Día" : v === "week" ? "Semana" : "Mes"}
              </button>
            ))}
          </div>

          {data.isAdmin && (
            <select
              value={barberFilter}
              onChange={(e) => setBarberFilter(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm sm:h-9 sm:flex-none"
            >
              <option value="all">Todos los barberos</option>
              {data.barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm sm:h-9 sm:flex-none"
          >
            <option value="all">Todos los estados</option>
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {APPOINTMENT_STATUS[s]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex sm:flex-wrap">
          <Button variant="outline" onClick={() => setWalkInOpen(true)}>
            <Footprints className="h-4 w-4" /> Corte sin turno
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Agendar turno
          </Button>
        </div>
      </div>

      {/* Vistas */}
      {data.view === "month" ? (
        <MonthView
          date={data.date}
          appointments={filtered}
          onSelect={setSelected}
          onNavigate={(d) => navigate("day", d)}
        />
      ) : data.view === "week" ? (
        <WeekView date={data.date} appointments={filtered} onSelect={setSelected} />
      ) : (
        <DaySchedule
          key={dayViewKey}
          appointments={filtered}
          onSelect={setSelected}
          onBook={() => setCreateOpen(true)}
        />
      )}

      {/* Detalle de turno */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.customerName}</DialogTitle>
                <DialogDescription>
                  {formatTime24(selected.startsAt)} – {formatTime24(selected.endsAt)} (
                  {selected.durationMin} min) · {selected.serviceName} ·{" "}
                  {selected.barberName}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={APPOINTMENT_STATUS_BADGE[selected.status]}>
                  {APPOINTMENT_STATUS[selected.status]}
                </Badge>
                <Badge variant="outline">
                  {selected.source === "PUBLIC" ? "Reserva online" : "Manual"}
                </Badge>
                {selected.isGuest && (
                  <Badge variant="secondary">Sin ficha de cliente</Badge>
                )}
                {selected.customerDni && (
                  <Badge variant="outline">DNI {selected.customerDni}</Badge>
                )}
              </div>

              {selected.notes && (
                <p className="rounded-md bg-muted p-3 text-sm">{selected.notes}</p>
              )}

              {selected.isGuest && selected.status === "PENDING" && (
                <p className="rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">
                  Este turno se cargó solo con nombre y apellido. Para
                  acreditarlo y sumar el sello vas a necesitar el DNI del
                  cliente; también podés finalizarlo sin acreditar sello.
                </p>
              )}

              <DialogFooter className="flex-wrap">
                {selected.status === "PENDING" && (
                  <>
                    <Button size="sm" onClick={() => setFinishOpen(true)}>
                      <UserCheck className="h-4 w-4" /> Asistió
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        act(() =>
                          setAppointmentStatusAction({
                            id: selected.id,
                            status: "NO_SHOW",
                          }),
                        )
                      }
                    >
                      <UserX className="h-4 w-4" /> Ausente
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="h-4 w-4" /> Editar
                    </Button>
                  </>
                )}
                {selected.status !== "COMPLETED" && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => {
                      setDeleteTarget(selected);
                      setSelected(null);
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Borrar
                  </Button>
                )}
                {selected.status !== "PENDING" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelected(null)}
                  >
                    Cerrar
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && !busy && setDeleteTarget(null)}
        title="Borrar turno"
        description={
          deleteTarget
            ? `¿Borrar el turno de ${deleteTarget.customerName} (${formatTime24(deleteTarget.startsAt)} – ${formatTime24(deleteTarget.endsAt)})? Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Borrar turno"
        busy={busy}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await act(() => deleteAppointmentAction({ id: deleteTarget.id }));
          setDeleteTarget(null);
        }}
      />

      <BookDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        data={data}
        onDone={handleCreated}
      />

      <EditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        appt={selected}
        data={data}
        onSave={(input) =>
          act(() =>
            rescheduleAppointmentAction({
              id: input.id,
              date: input.date,
              time: input.time,
              durationMin: input.durationMin,
              serviceId: input.serviceId,
              barberId: input.barberId,
            }),
          )
        }
      />

      <FinishDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        appt={selected}
        data={data}
        busy={busy}
        onFinish={async (serviceId, price, dni, skipStamp) => {
          if (!selected) return;
          const r = await completeAppointmentAction({
            id: selected.id,
            serviceId,
            price,
            dni: dni || undefined,
            skipStamp,
          });
          if (r.ok) {
            toast.success(
              skipStamp
                ? "Asistió: turno finalizado sin acreditar sello"
                : r.data?.rewardCreated
                  ? "Asistió: corte finalizado ¡y premio generado!"
                  : "Asistió: corte finalizado",
            );
            setFinishOpen(false);
            setSelected(null);
            setCalendarVersion((v) => v + 1);
            router.refresh();
          } else toast.error(r.error ?? "Error");
        }}
      />

      <WalkInDialog
        open={walkInOpen}
        onOpenChange={setWalkInOpen}
        data={data}
        onDone={() => {
          setWalkInOpen(false);
          setCalendarVersion((v) => v + 1);
          router.refresh();
        }}
      />
    </div>
  );
}

function ApptCard({ a, onSelect }: { a: Appt; onSelect: (a: Appt) => void }) {
  return (
    <button
      onClick={() => onSelect(a)}
      className={cn(
        "w-full rounded-lg border p-2 text-left transition-colors hover:border-brand/50 hover:bg-accent",
        a.status === "CANCELLED" && "opacity-50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-brand">
          {formatTime24(a.startsAt)} – {formatTime24(a.endsAt)}
        </span>
        <Badge variant={APPOINTMENT_STATUS_BADGE[a.status]} className="px-1.5 py-0 text-[10px]">
          {APPOINTMENT_STATUS[a.status]}
        </Badge>
      </div>
      <div className="mt-0.5 truncate text-sm font-medium">{a.customerName}</div>
      <div className="truncate text-xs text-muted-foreground">
        {a.serviceName} · {a.durationMin} min
        {a.barberName ? ` · ${a.barberName}` : ""}
      </div>
    </button>
  );
}

/** Vista Día: solo turnos agendados, ordenados y separados en mañana (AM) y tarde (PM). */
function DaySchedule({
  appointments,
  onSelect,
  onBook,
}: {
  appointments: Appt[];
  onSelect: (a: Appt) => void;
  onBook: () => void;
}) {
  const sorted = useMemo(
    () =>
      [...appointments].sort(
        (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
      ),
    [appointments],
  );
  const am = sorted.filter((a) => new Date(a.startsAt).getHours() < 12);
  const pm = sorted.filter((a) => new Date(a.startsAt).getHours() >= 12);

  if (sorted.length === 0) {
    return (
      <div className="rounded-xl border border-dashed py-14 text-center">
        <CalendarDays className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" />
        <p className="text-sm text-muted-foreground">
          No hay turnos agendados para esta fecha.
        </p>
        <Button className="mt-4" onClick={onBook}>
          <Plus className="h-4 w-4" /> Agendar turno
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ScheduleSection
        label="Mañana"
        tag="AM"
        icon={<Sun className="h-4 w-4" />}
        tone="am"
        items={am}
        onSelect={onSelect}
      />
      <ScheduleSection
        label="Tarde"
        tag="PM"
        icon={<Moon className="h-4 w-4" />}
        tone="pm"
        items={pm}
        onSelect={onSelect}
      />
    </div>
  );
}

/** Fila de turnos agendados de un tramo (mañana AM o tarde PM), en orden cronológico. */
function ScheduleSection({
  label,
  tag,
  icon,
  tone,
  items,
  onSelect,
}: {
  label: string;
  tag: string;
  icon: ReactNode;
  tone: "am" | "pm";
  items: Appt[];
  onSelect: (a: Appt) => void;
}) {
  return (
    <section
      aria-label={`${label} (${tag})`}
      className="rounded-xl border bg-card/60 p-3"
    >
      <div className="mb-2.5 flex items-center gap-2">
        <span
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-full",
            tone === "am"
              ? "bg-amber-500/15 text-amber-500"
              : "bg-indigo-500/15 text-indigo-400",
          )}
        >
          {icon}
        </span>
        <h2 className="text-sm font-semibold">{label}</h2>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
          {tag}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {items.length} turno{items.length === 1 ? "" : "s"}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          Sin turnos agendados en este tramo.
        </p>
      ) : (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {items.map((a) => (
            <ApptCard key={a.id} a={a} onSelect={onSelect} />
          ))}
        </div>
      )}
    </section>
  );
}

/** Bloques libres del día para la vista Día (según barbero y duración a calcular). */
function useDayFreeSlots(params: {
  enabled: boolean;
  date: string;
  durationMin: number;
  barberId?: string;
  version: number;
}) {
  const { enabled, date, durationMin, barberId, version } = params;
  const [slots, setSlots] = useState<FreeSlotDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedKey, setCheckedKey] = useState("");

  const validDuration =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
  const active = enabled && !!date && validDuration;
  const requestKey = `${enabled}|${date}|${durationMin}|${barberId ?? ""}|${version}`;

  useEffect(() => {
    if (!active) {
      setSlots([]);
      setLoading(false);
      setError(null);
      setCheckedKey(requestKey);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      const r = await getDayFreeSlotsAction({
        date,
        durationMin,
        barberId,
      });
      if (cancelled) return;
      setLoading(false);
      setCheckedKey(requestKey);
      if (r.ok && r.data) {
        setSlots(r.data.slots);
      } else {
        setSlots([]);
        setError(r.ok ? "No se pudieron calcular los horarios." : r.error);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, date, durationMin, barberId, requestKey]);

  // Mientras la clave pedida no coincida con la última respondida, sigue "cargando"
  // (evita mostrar horarios de la fecha/duración anterior).
  return { slots, loading: active && (loading || checkedKey !== requestKey), error };
}

function WeekView({
  date,
  appointments,
  onSelect,
}: {
  date: string;
  appointments: Appt[];
  onSelect: (a: Appt) => void;
}) {
  const start = new Date(date + "T00:00:00");
  const monday = new Date(start);
  monday.setDate(start.getDate() - ((start.getDay() + 6) % 7));

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });

  return (
    <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 xl:grid-cols-7">
      {days.map((d) => {
        const key = toDateKey(d);
        const list = appointments.filter((a) => a.startsAt.slice(0, 10) === key);
        const today = key === toDateKey(new Date());
        return (
          <div key={key} className="min-h-0 rounded-lg border bg-card p-2 sm:min-h-[120px]">
            <div className={cn("mb-2 flex items-center justify-between text-sm", today && "text-brand")}>
              <span className="font-semibold">{DAY_NAMES[d.getDay()]}</span>
              <span className="text-muted-foreground">{d.getDate()}</span>
            </div>
            <div className="space-y-1.5">
              {list.slice(0, 4).map((a) => (
                <ApptCard key={a.id} a={a} onSelect={onSelect} />
              ))}
              {list.length > 4 && (
                <div className="text-center text-xs text-muted-foreground">
                  +{list.length - 4} más
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MonthView({
  date,
  appointments,
  onSelect,
  onNavigate,
}: {
  date: string;
  appointments: Appt[];
  onSelect: (a: Appt) => void;
  onNavigate: (date: string) => void;
}) {
  const base = new Date(date + "T00:00:00");
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // lunes primero

  const cells: (Date | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(new Date(base.getFullYear(), base.getMonth(), d));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div className="min-w-[620px] overflow-hidden rounded-xl border bg-card">
        <div className="grid grid-cols-7 border-b">
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((n) => (
            <div key={n} className="p-1.5 text-center text-xs font-medium uppercase text-muted-foreground sm:p-2">
              {n}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            if (!d) return <div key={i} className="min-h-[84px] border-b border-r" />;
            const key = toDateKey(d);
            const list = appointments.filter((a) => a.startsAt.slice(0, 10) === key);
            const today = key === toDateKey(new Date());
            return (
              <button
                key={i}
                onClick={() => onNavigate(key)}
                className="min-h-[84px] border-b border-r p-1.5 text-left transition-colors hover:bg-accent"
              >
                <div
                  className={cn(
                    "mb-1 flex h-6 w-6 items-center justify-center rounded-full text-sm",
                    today ? "bg-brand font-bold text-brand-foreground" : "",
                  )}
                >
                  {d.getDate()}
                </div>
                <div className="space-y-0.5">
                  {list.slice(0, 2).map((a) => (
                    <div
                      key={a.id}
                      className="truncate rounded bg-muted px-1 py-0.5 text-[10px]"
                    >
                      {formatTime24(a.startsAt)} {a.customerName.split(" ")[0]} · {a.durationMin}m
                    </div>
                  ))}
                  {list.length > 2 && (
                    <div className="text-[10px] text-muted-foreground">+{list.length - 2}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const DURATION_PRESETS = [15, 30, 45, 60];

type SlotDto = { startsAt: string; endsAt: string };

/** Consulta los horarios disponibles del barbero para una fecha y duración. */
function useAgendaSlots(params: {
  enabled: boolean;
  barberId: string;
  date: string;
  durationMin: number;
  excludeId?: string;
  includeTime?: string;
}) {
  const { enabled, barberId, date, durationMin, excludeId, includeTime } = params;
  const includeTimeRef = useRef(includeTime);
  includeTimeRef.current = includeTime;

  const [slots, setSlots] = useState<SlotDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedKey, setCheckedKey] = useState("");

  const validDuration =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
  const active = enabled && !!barberId && !!date && validDuration;
  const requestKey = `${enabled}|${barberId}|${date}|${durationMin}|${excludeId ?? ""}`;

  useEffect(() => {
    if (!active) {
      setSlots([]);
      setLoading(false);
      setError(null);
      setCheckedKey(requestKey);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      const r = await getAgendaSlotsAction({
        barberId,
        date,
        durationMin,
        excludeAppointmentId: excludeId,
        includeTime: includeTimeRef.current || undefined,
      });
      if (cancelled) return;
      setLoading(false);
      setCheckedKey(requestKey);
      if (r.ok && r.data) {
        setSlots(r.data.slots);
      } else {
        setSlots([]);
        setError(r.ok ? "No se pudieron calcular los horarios." : r.error);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, barberId, date, durationMin, excludeId, requestKey]);

  // "Cargando" también cuando cambiaron los parámetros y aún no llegó la respuesta.
  return { slots, loading: active && (loading || checkedKey !== requestKey), error };
}

/**
 * Verifica en el servidor que un horario esté libre de superposiciones.
 * No restringe horario laboral: el panel puede agendar fuera de atención.
 */
function useTimeFreeCheck(params: {
  enabled: boolean;
  barberId: string;
  date: string;
  time: string;
  durationMin: number;
  excludeId?: string;
}) {
  const { enabled, barberId, date, time, durationMin, excludeId } = params;
  const [available, setAvailable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedKey, setCheckedKey] = useState("");

  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  const validDuration =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
  const active = enabled && !!barberId && !!date && validTime && validDuration;
  const requestKey = `${enabled}|${barberId}|${date}|${time}|${durationMin}|${excludeId ?? ""}`;

  useEffect(() => {
    if (!active) {
      setAvailable(null);
      setLoading(false);
      setError(null);
      setCheckedKey(requestKey);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      const r = await checkAppointmentTimeAction({
        barberId,
        date,
        time,
        durationMin,
        excludeAppointmentId: excludeId,
      });
      if (cancelled) return;
      setLoading(false);
      setCheckedKey(requestKey);
      if (r.ok && r.data) {
        setAvailable(r.data.available);
      } else {
        setAvailable(null);
        setError(r.ok ? "No se pudo verificar el horario." : r.error);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, barberId, date, time, durationMin, excludeId, requestKey]);

  const pending = active && (loading || checkedKey !== requestKey);
  return {
    available: active ? available : null,
    loading: pending,
    error: active ? error : null,
  };
}

/** Selector de duración del turno en minutos (input + atajos). */
function DurationField({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>Duración (min)</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="number"
          min={5}
          max={480}
          step={5}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) =>
            onChange(e.target.value === "" ? 0 : Number(e.target.value))
          }
          className="w-20"
        />
        <div className="flex flex-wrap gap-1">
          {DURATION_PRESETS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              className={cn(
                "min-h-9 rounded-md border px-2.5 py-1 text-xs transition-colors sm:min-h-0 sm:px-2",
                value === d
                  ? "border-brand bg-brand/15 text-brand"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Tarjetas de horarios sugeridos (dentro del horario de atención). */
function SlotGrid({
  slots,
  loading,
  error,
  value,
  onChange,
}: {
  slots: SlotDto[];
  loading: boolean;
  error: string | null;
  value: string;
  onChange: (time: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Horarios disponibles</Label>
        {!loading && !error && slots.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {slots.length} horario{slots.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          <Spinner /> Calculando horarios...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      ) : slots.length === 0 ? (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          No hay horarios dentro del horario de atención para esa fecha, duración y
          barbero. Podés elegir otra hora manualmente.
        </div>
      ) : (
        <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
          {slots.map((s) => {
            const key = formatTime24(s.startsAt);
            const active = key === value;
            return (
              <button
                key={s.startsAt}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(key)}
                className={cn(
                  "min-h-10 rounded-lg border px-2 py-2 text-left transition-colors sm:min-h-0 sm:py-1.5",
                  active
                    ? "border-brand bg-brand/15 text-brand"
                    : "bg-card hover:border-brand/50 hover:bg-accent",
                )}
              >
                <span className="block text-sm font-semibold leading-tight">
                  {key}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  hasta {formatTime24(s.endsAt)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Calendario mensual compacto para elegir el día del turno. */
function MiniCalendar({
  month,
  onMonthChange,
  selected,
  onSelect,
}: {
  month: Date;
  onMonthChange: (m: Date) => void;
  selected: string;
  onSelect: (dateKey: string) => void;
}) {
  const todayKey = toDateKey(new Date());
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const first = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // lunes primero

  const cells: (Date | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, monthIndex, d));
  while (cells.length % 7 !== 0) cells.push(null);

  function shiftMonth(delta: number) {
    onMonthChange(new Date(year, monthIndex + delta, 1));
  }

  const monthName = new Intl.DateTimeFormat("es-AR", { month: "long" }).format(first);
  const monthLabel = `${capitalizeFirst(monthName)} ${year}`;

  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          onClick={() => shiftMonth(-1)}
          aria-label="Mes anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{monthLabel}</span>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              onMonthChange(new Date(now.getFullYear(), now.getMonth(), 1));
              onSelect(toDateKey(now));
            }}
            className="rounded-md border px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            Hoy
          </button>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 w-10 p-0 sm:h-8 sm:w-8"
          onClick={() => shiftMonth(1)}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="mb-1 grid grid-cols-7">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((n) => (
          <div
            key={n}
            className="py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {n}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((d, i) => {
          if (!d) return <div key={`b-${i}`} className="h-9" />;
          const key = toDateKey(d);
          const isSelected = key === selected;
          const isToday = key === todayKey;
          const isPast = key < todayKey;
          return (
            <div key={key} className="flex justify-center">
              <button
                type="button"
                disabled={isPast}
                aria-disabled={isPast}
                aria-pressed={isSelected}
                aria-label={
                  isPast
                    ? `${capitalizeFirst(formatLongDate(key))} (día pasado, no disponible)`
                    : capitalizeFirst(formatLongDate(key))
                }
                onClick={() => {
                  if (!isPast) onSelect(key);
                }}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-full text-sm transition-colors sm:h-9 sm:w-9",
                  isPast
                    ? "cursor-not-allowed text-muted-foreground/35"
                    : isSelected
                      ? "bg-brand font-semibold text-brand-foreground shadow-sm"
                      : isToday
                        ? "font-semibold text-brand ring-1 ring-brand hover:bg-brand/10"
                        : "hover:bg-accent",
                )}
              >
                {d.getDate()}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Horarios disponibles del día en dos filas: mañana (AM) y tarde (PM). */
function SlotRows({
  slots,
  loading,
  error,
  onPick,
}: {
  slots: FreeSlotDto[];
  loading: boolean;
  error: string | null;
  onPick: (slot: FreeSlotDto) => void;
}) {
  const am = slots.filter((s) => new Date(s.startsAt).getHours() < 12);
  const pm = slots.filter((s) => new Date(s.startsAt).getHours() >= 12);

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        <Spinner /> Calculando horarios disponibles...
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
        {error}
      </div>
    );
  }
  if (slots.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
        No hay horarios disponibles para ese día con esta duración y barbero.
      </div>
    );
  }

  const renderRow = (
    label: string,
    tag: string,
    icon: ReactNode,
    tone: "am" | "pm",
    list: FreeSlotDto[],
  ) => (
    <div className="flex flex-col gap-1.5 rounded-lg border bg-card/60 p-2.5 sm:flex-row sm:items-start sm:gap-2">
      <div className="flex shrink-0 items-center gap-1 text-xs font-semibold sm:w-20 sm:pt-1.5">
        <span className={tone === "am" ? "text-amber-500" : "text-indigo-400"}>
          {icon}
        </span>
        {label}
        <span className="text-[10px] font-medium text-muted-foreground">{tag}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {list.length === 0 ? (
          <span className="py-1.5 text-xs text-muted-foreground">Sin horarios</span>
        ) : (
          list.map((s) => (
            <button
              key={s.startsAt}
              type="button"
              onClick={() => onPick(s)}
              className="min-h-10 rounded-lg border bg-card px-2.5 py-2 text-left transition-colors hover:border-brand/60 hover:bg-brand/10 sm:py-1.5"
            >
              <span className="block text-sm font-semibold leading-tight">
                {formatTime24(s.startsAt)}
              </span>
              <span className="block text-[10px] leading-tight text-muted-foreground">
                hasta {formatTime24(s.endsAt)}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-2">
      {renderRow("Mañana", "AM", <Sun className="h-3.5 w-3.5" />, "am", am)}
      {renderRow("Tarde", "PM", <Moon className="h-3.5 w-3.5" />, "pm", pm)}
    </div>
  );
}

/** Diálogo para agendar un turno: calendario → horarios disponibles → datos. */
function BookDialog({
  open,
  onOpenChange,
  data,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: AgendaData;
  onDone: (date: string) => void;
}) {
  const defaultBarberId = data.isAdmin
    ? (data.barbers.find((b) => b.isPrimary && b.active)?.id ??
      data.barbers.find((b) => b.active)?.id ??
      "")
    : (data.barberScopeId ?? "");

  const barbers = data.isAdmin
    ? data.barbers.filter((b) => b.active)
    : data.barbers.filter((b) => b.id === data.barberScopeId);

  const [step, setStep] = useState<"datetime" | "details">("datetime");
  const [month, setMonth] = useState(() => {
    const d = new Date(data.date + "T00:00:00");
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [date, setDate] = useState("");
  const [barberId, setBarberId] = useState(defaultBarberId);
  const [stepMin, setStepMin] = useState(data.defaultDurationMin);
  const [customTime, setCustomTime] = useState("");
  const [time, setTime] = useState("");
  const [durationMin, setDurationMin] = useState(data.defaultDurationMin);
  const [newName, setNewName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [newDni, setNewDni] = useState("");
  const [newWhatsapp, setNewWhatsapp] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const d = new Date(data.date + "T00:00:00");
    setStep("datetime");
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setDate("");
    setBarberId(defaultBarberId);
    setStepMin(data.defaultDurationMin);
    setDurationMin(data.defaultDurationMin);
    setCustomTime("");
    setTime("");
    setServiceId("");
    setNewName("");
    setNewLastName("");
    setNewDni("");
    setNewWhatsapp("");
    setNotes("");
  }, [open, data.date, data.defaultDurationMin, defaultBarberId]);

  const stepMinValid = Number.isInteger(stepMin) && stepMin >= 5 && stepMin <= 480;
  const durationValid =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;

  // Paso 1: horarios libres del día elegido, estimados en bloques de `stepMin`
  // minutos y encadenados (si hay un turno, el siguiente empieza al terminar).
  const {
    slots: daySlots,
    loading: daySlotsLoading,
    error: daySlotsError,
  } = useDayFreeSlots({
    enabled: open && step === "datetime" && !!date && stepMinValid,
    date,
    durationMin: stepMin,
    barberId: barberId || undefined,
    version: 0,
  });

  // Paso 2: verifica que el horario elegido no se superponga con otro turno
  // (sin restringir horario laboral: el panel puede agendar fuera de atención).
  const {
    available: timeFree,
    loading: detailLoading,
    error: detailError,
  } = useTimeFreeCheck({
    enabled: open && step === "details",
    barberId,
    date,
    time,
    durationMin,
  });
  const slotValid = !!time && timeFree === true;

  const barberName = barbers.find((b) => b.id === barberId)?.name ?? "";
  const customTimeValid = /^([01]\d|2[0-3]):[0-5]\d$/.test(customTime);

  function pickDay(key: string) {
    setDate(key);
    setCustomTime("");
    setTime("");
  }

  function goToDetails(startTime: string) {
    setTime(startTime);
    const svc = data.services.find((s) => s.id === serviceId);
    setDurationMin(svc ? svc.durationMin : stepMin);
    setStep("details");
  }

  function pickSlot(slot: FreeSlotDto) {
    goToDetails(formatTime24(slot.startsAt));
  }

  function backToDateTime() {
    if (durationValid) setStepMin(durationMin);
    setCustomTime("");
    setTime("");
    setStep("datetime");
  }

  function handleServiceChange(id: string) {
    setServiceId(id);
    const svc = data.services.find((s) => s.id === id);
    if (svc) setDurationMin(svc.durationMin);
  }

  async function submit() {
    if (!serviceId || !barberId || !date || !time) {
      toast.error("Completá fecha, horario, servicio y barbero");
      return;
    }
    if (!durationValid) {
      toast.error("La duración debe estar entre 5 y 480 minutos");
      return;
    }
    if (!slotValid) {
      toast.error("Elegí un horario disponible");
      return;
    }
    if (newName.trim().length < 2 || newLastName.trim().length < 2) {
      toast.error("Completá nombre y apellido del cliente");
      return;
    }
    if (newDni.trim() && newDni.trim().length < 4) {
      toast.error("El DNI es inválido");
      return;
    }

    setBusy(true);
    const r = await createAppointmentAction({
      name: newName.trim(),
      lastName: newLastName.trim(),
      dni: newDni.trim() || undefined,
      whatsapp: newWhatsapp.trim() || undefined,
      serviceId,
      barberId,
      date,
      time,
      durationMin,
      notes: notes || undefined,
    });
    setBusy(false);
    if (r.ok) {
      toast.success("Turno creado");
      onDone(date);
    } else {
      toast.error(r.error ?? "Error");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {step === "datetime" ? (
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="pr-8">Agendar turno</DialogTitle>
            <DialogDescription>
              ¿Qué día querés agendar el turno? Elegí un día del calendario y después un
              horario disponible.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              {data.isAdmin && barbers.length > 1 && (
                <div className="w-full space-y-2 sm:min-w-[200px] sm:flex-1">
                  <Label>Barbero</Label>
                  <Select value={barberId} onValueChange={setBarberId}>
                    <SelectTrigger>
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
              )}
              <div className="space-y-2">
                <Label htmlFor="book-step">Calcular cada</Label>
                <div className="flex h-10 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 sm:h-9">
                  <input
                    id="book-step"
                    type="number"
                    min={5}
                    max={480}
                    step={5}
                    value={Number.isFinite(stepMin) ? stepMin : ""}
                    onChange={(e) =>
                      setStepMin(e.target.value === "" ? 0 : Number(e.target.value))
                    }
                    className="h-7 w-16 bg-transparent text-base font-medium outline-none sm:text-sm"
                  />
                  <span className="text-xs text-muted-foreground">min</span>
                </div>
              </div>
            </div>
            {!stepMinValid ? (
              <p className="text-xs text-destructive">
                Ingresá un valor entre 5 y 480 minutos.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Cada horario se estima de {stepMin} min. Si hay un turno agendado, el
                siguiente empieza cuando termina.
              </p>
            )}

            <MiniCalendar
              month={month}
              onMonthChange={setMonth}
              selected={date}
              onSelect={pickDay}
            />

            {date ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>
                    Horarios disponibles · {capitalizeFirst(formatLongDate(date))}
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Tocá un horario para continuar
                  </span>
                </div>
                <SlotRows
                  slots={daySlots}
                  loading={daySlotsLoading}
                  error={daySlotsError}
                  onPick={pickSlot}
                />

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2.5">
                  <Label htmlFor="book-custom-time" className="w-full text-xs font-medium sm:w-auto">
                    Agendar a otra hora (fuera del horario de atención)
                  </Label>
                  <input
                    id="book-custom-time"
                    type="time"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-base sm:h-9 sm:flex-none sm:text-sm"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!customTimeValid}
                    onClick={() => goToDetails(customTime)}
                  >
                    Usar este horario
                  </Button>
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">
                Elegí un día del calendario para ver los horarios disponibles.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : (
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Confirmar turno</DialogTitle>
            <DialogDescription>Completá los datos del turno.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <CalendarDays className="h-4 w-4 text-brand" />
                <span className="font-medium">
                  {capitalizeFirst(formatShortDate(date))}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="font-semibold text-brand">
                  {time} –{" "}
                  {durationValid ? endTimeLabel(date, time, durationMin) : "--:--"}
                </span>
                {barberName && (
                  <>
                    <span className="text-muted-foreground">·</span>
                    <span>{barberName}</span>
                  </>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 sm:h-8"
                onClick={backToDateTime}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Cambiar horario
              </Button>
            </div>

            <div className="space-y-2">
              <Label>Cliente</Label>
              <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs" htmlFor="book-name">
                    Nombre
                  </Label>
                  <Input
                    id="book-name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs" htmlFor="book-lastname">
                    Apellido
                  </Label>
                  <Input
                    id="book-lastname"
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs" htmlFor="book-dni">
                    DNI (opcional)
                  </Label>
                  <Input
                    id="book-dni"
                    inputMode="numeric"
                    value={newDni}
                    onChange={(e) => setNewDni(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs" htmlFor="book-wa">
                    WhatsApp (opcional)
                  </Label>
                  <Input
                    id="book-wa"
                    inputMode="tel"
                    value={newWhatsapp}
                    onChange={(e) => setNewWhatsapp(e.target.value)}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Si ingresás el DNI, el turno se vincula al cliente (o se crea
                su ficha) y podrá acreditar el sello por QR. Si lo dejás vacío,
                el turno queda solo con nombre y apellido.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Servicio</Label>
                <Select value={serviceId} onValueChange={handleServiceChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar servicio" />
                  </SelectTrigger>
                  <SelectContent>
                    {data.services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.durationMin} min)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <DurationField value={durationMin} onChange={setDurationMin} />
            </div>

            <div className="space-y-2">
              <Label>Observaciones</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {!durationValid ? (
              <p className="text-xs text-destructive">
                La duración debe estar entre 5 y 480 minutos.
              </p>
            ) : detailLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Spinner /> Verificando disponibilidad...
              </div>
            ) : detailError ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {detailError}
              </div>
            ) : !slotValid ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <span>
                  El horario {time} se superpone con otro turno agendado para ese barbero
                  (con esta duración de {durationMin} min). Elegí otro horario.
                </span>
                <Button type="button" size="sm" variant="outline" onClick={backToDateTime}>
                  <ArrowLeft className="h-3.5 w-3.5" /> Elegir otro horario
                </Button>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              onClick={submit}
              disabled={
                busy || detailLoading || !durationValid || !!detailError || !slotValid
              }
            >
              {busy ? <Spinner /> : null} Crear turno
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

function EditDialog({
  open,
  onOpenChange,
  appt,
  data,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  appt: Appt | null;
  data: AgendaData;
  onSave: (input: {
    id: string;
    date: string;
    time: string;
    durationMin: number;
    serviceId: string;
    barberId: string;
  }) => void;
}) {
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [date, setDate] = useState("");
  const [durationMin, setDurationMin] = useState(30);
  const [time, setTime] = useState("");

  useEffect(() => {
    if (appt) {
      setServiceId(appt.serviceId);
      setBarberId(appt.barberId);
      setDate(toDateKey(new Date(appt.startsAt)));
      setDurationMin(appt.durationMin);
      setTime(formatTime24(appt.startsAt));
    }
  }, [appt]);

  const {
    slots,
    loading: slotsLoading,
    error: slotsError,
  } = useAgendaSlots({
    enabled: open && !!appt,
    barberId,
    date,
    durationMin,
    excludeId: appt?.id,
    includeTime: time || undefined,
  });
  // El panel puede agendar fuera del horario de atención: solo importa que no
  // se superponga con otro turno del barbero.
  const {
    available: timeFree,
    loading: checkLoading,
    error: checkError,
  } = useTimeFreeCheck({
    enabled: open && !!appt,
    barberId,
    date,
    time,
    durationMin,
    excludeId: appt?.id,
  });
  const durationValid =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
  const timeValid = !!time && timeFree === true;

  const todayKey = toDateKey(new Date());
  const originalDateKey = appt ? toDateKey(new Date(appt.startsAt)) : "";
  const originalTime = appt ? formatTime24(appt.startsAt) : "";
  const dateMin =
    originalDateKey && originalDateKey < todayKey ? originalDateKey : todayKey;
  // No se puede reubicar el turno en una fecha u hora que ya pasó (sí editarlo
  // sin cambiarle el horario).
  const pastMoveBlocked =
    !!date &&
    ((date < todayKey && date !== originalDateKey) ||
      (originalDateKey < todayKey &&
        date === originalDateKey &&
        time !== originalTime));

  if (!appt) return null;

  function handleServiceChange(id: string) {
    setServiceId(id);
    const svc = data.services.find((s) => s.id === id);
    if (svc) setDurationMin(svc.durationMin);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar turno</DialogTitle>
          <DialogDescription>
            Cambiar fecha, hora, duración, servicio o barbero.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Servicio</Label>
              <Select value={serviceId} onValueChange={handleServiceChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {data.services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {data.isAdmin && (
              <div className="space-y-2">
                <Label>Barbero</Label>
                <Select value={barberId} onValueChange={setBarberId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {data.barbers.map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Fecha</Label>
              <Input
                type="date"
                value={date}
                min={dateMin}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-time">Hora</Label>
              <Input
                id="edit-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full sm:w-36"
              />
              <p className="text-xs text-muted-foreground">
                Podés agendar fuera del horario de atención.
              </p>
            </div>
          </div>

          <DurationField value={durationMin} onChange={setDurationMin} />

          <SlotGrid
            slots={slots}
            loading={slotsLoading}
            error={slotsError}
            value={time}
            onChange={setTime}
          />

          {!durationValid ? (
            <p className="text-xs text-destructive">
              La duración debe estar entre 5 y 480 minutos.
            </p>
          ) : pastMoveBlocked ? (
            <p className="text-xs text-destructive">
              No se puede reubicar el turno en una fecha u hora que ya pasó.
            </p>
          ) : checkLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner /> Verificando disponibilidad...
            </div>
          ) : checkError ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {checkError}
            </div>
          ) : timeFree === false ? (
            <p className="text-xs text-destructive">
              El horario {time} se superpone con otro turno agendado para ese barbero.
              Elegí otro.
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={checkLoading || !durationValid || !timeValid || pastMoveBlocked}
            onClick={() =>
              onSave({
                id: appt.id,
                date,
                time,
                durationMin,
                serviceId,
                barberId,
              })
            }
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FinishDialog({
  open,
  onOpenChange,
  appt,
  data,
  busy,
  onFinish,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  appt: Appt | null;
  data: AgendaData;
  busy: boolean;
  onFinish: (
    serviceId: string,
    price: number,
    dni?: string,
    skipStamp?: boolean,
  ) => Promise<void> | void;
}) {
  const [serviceId, setServiceId] = useState("");
  const [price, setPrice] = useState("");
  const [dni, setDni] = useState("");
  const [finishing, setFinishing] = useState<"stamp" | "no-stamp" | null>(null);
  useEffect(() => {
    if (appt) {
      setServiceId(appt.serviceId);
      setPrice(String(appt.price));
      setDni(appt.customerDni ?? "");
      setFinishing(null);
    }
  }, [appt]);

  if (!appt) return null;
  const needsDni = !appt.customerId;
  const loyaltyEnabled = data.loyaltyEnabled;
  const working = busy || finishing !== null;

  async function submit(skipStamp: boolean) {
    if (!serviceId) {
      toast.error("Seleccioná un servicio");
      return;
    }
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      toast.error("Ingresá un precio válido");
      return;
    }
    const cleanDni = dni.trim();
    if (!skipStamp && needsDni && cleanDni.length < 4) {
      toast.error("Ingresá el DNI del cliente para vincularlo y acreditar el sello");
      return;
    }
    if (skipStamp && cleanDni.length > 0 && cleanDni.length < 4) {
      toast.error("El DNI ingresado es inválido");
      return;
    }
    setFinishing(skipStamp ? "no-stamp" : "stamp");
    try {
      await onFinish(
        serviceId,
        priceNum,
        cleanDni ? cleanDni : undefined,
        skipStamp,
      );
    } finally {
      setFinishing(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Finalizar turno (Asistió)</DialogTitle>
          <DialogDescription>
            {loyaltyEnabled
              ? `Registrá el corte y elegí si acreditás un sello de fidelización para ${appt.customerName}.`
              : `Registrá el corte para ${appt.customerName}. Esta barbería no tiene fidelización activa, así que el turno se finaliza sin acreditar sello.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {needsDni && (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
              <Label htmlFor="finish-dni">DNI del cliente</Label>
              <Input
                id="finish-dni"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="DNI para vincular al cliente"
              />
              <p className="text-xs text-muted-foreground">
                {loyaltyEnabled
                  ? "El turno no tenía un cliente vinculado. Ingresá el DNI para buscar o crear su ficha y acreditar el sello. Si finalizás sin acreditar sello, podés dejarlo vacío y el turno se marca como finalizado."
                  : "El turno no tenía un cliente vinculado. Si ingresás el DNI se vincula la ficha y se registra el corte; si lo dejás vacío, el turno se marca como finalizado igual."}
              </p>
            </div>
          )}
          <div className="space-y-2">
            <Label>Servicio</Label>
            <Select value={serviceId} onValueChange={setServiceId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {data.services.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Precio</Label>
            <Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-2 sm:flex-wrap">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={working}
          >
            Cancelar
          </Button>
          {loyaltyEnabled ? (
            <>
              <Button
                variant="outline"
                onClick={() => void submit(true)}
                disabled={working}
              >
                {finishing === "no-stamp" ? (
                  <Spinner />
                ) : (
                  <Scissors className="h-4 w-4" />
                )}{" "}
                Finalizar sin acreditar sello
              </Button>
              <Button onClick={() => void submit(false)} disabled={working}>
                {finishing === "stamp" || busy ? (
                  <Spinner />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}{" "}
                Finalizar y acreditar sello
              </Button>
            </>
          ) : (
            <Button onClick={() => void submit(true)} disabled={working}>
              {finishing === "no-stamp" || busy ? (
                <Spinner />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}{" "}
              Finalizar sin acreditar sello
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WalkInDialog({
  open,
  onOpenChange,
  data,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: AgendaData;
  onDone: () => void;
}) {
  const barbers = data.isAdmin
    ? data.barbers.filter((b) => b.active)
    : data.barbers.filter((b) => b.id === data.barberScopeId);
  const defaultBarberId = data.isAdmin
    ? (barbers.find((b) => b.isPrimary)?.id ?? barbers[0]?.id ?? "")
    : (data.barberScopeId ?? "");

  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dni, setDni] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState(defaultBarberId);
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(data.customers.length > 0 ? "existing" : "new");
    setCustomerId("");
    setName("");
    setLastName("");
    setDni("");
    setWhatsapp("");
    setServiceId("");
    setBarberId(defaultBarberId);
    setPrice("");
    setNotes("");
  }, [open, data.customers.length, defaultBarberId]);

  function handleService(id: string) {
    setServiceId(id);
    const s = data.services.find((x) => x.id === id);
    if (s) setPrice(String(s.price));
  }

  async function submit() {
    if (!serviceId) {
      toast.error("Seleccioná un servicio");
      return;
    }
    if (mode === "existing" && !customerId) {
      toast.error("Seleccioná un cliente");
      return;
    }
    if (mode === "new") {
      if (name.trim().length < 2 || lastName.trim().length < 2) {
        toast.error("Completá nombre y apellido");
        return;
      }
      if (dni.trim().length < 4) {
        toast.error("Ingresá el DNI del cliente para poder acreditar el sello");
        return;
      }
    }
    const priceNum = price === "" ? undefined : Number(price);
    if (priceNum !== undefined && (!Number.isFinite(priceNum) || priceNum < 0)) {
      toast.error("Ingresá un precio válido");
      return;
    }
    setBusy(true);
    const r = await registerWalkInCutAction({
      customerId: mode === "existing" ? customerId : undefined,
      name: mode === "new" ? name.trim() : undefined,
      lastName: mode === "new" ? lastName.trim() : undefined,
      dni: mode === "new" ? dni.trim() : undefined,
      whatsapp: mode === "new" ? whatsapp.trim() || undefined : undefined,
      serviceId,
      barberId: barberId || undefined,
      price: priceNum,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (r.ok) {
      toast.success(
        r.data?.rewardCreated
          ? "Corte sin turno registrado ¡y premio generado!"
          : "Corte sin turno registrado",
      );
      onDone();
    } else {
      toast.error(r.error ?? "Error");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8">
            <Footprints className="h-5 w-5 shrink-0 text-brand" /> Registrar corte sin turno
          </DialogTitle>
          <DialogDescription>
            Atención por orden de llegada — Sin turno previo. Se registra el
            corte y, si Fidelización está habilitado, se acredita un sello.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Cliente</Label>
              <div className="inline-flex rounded-lg border p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode("existing")}
                  className={cn(
                    "min-h-9 rounded-md px-2.5 py-1.5 font-medium transition-colors sm:min-h-0 sm:py-1",
                    mode === "existing"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  Cliente existente
                </button>
                <button
                  type="button"
                  onClick={() => setMode("new")}
                  className={cn(
                    "min-h-9 rounded-md px-2.5 py-1.5 font-medium transition-colors sm:min-h-0 sm:py-1",
                    mode === "new"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  Nuevo (con DNI)
                </button>
              </div>
            </div>

            {mode === "existing" ? (
              data.customers.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                  Todavía no hay clientes. Elegí &ldquo;Nuevo (con DNI)&rdquo; para
                  crear la ficha.
                </p>
              ) : (
                <Select value={customerId} onValueChange={setCustomerId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {data.customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} · {c.dni}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            ) : (
              <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Nombre</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Apellido</Label>
                  <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">DNI</Label>
                  <Input
                    inputMode="numeric"
                    value={dni}
                    onChange={(e) => setDni(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">WhatsApp (opcional)</Label>
                  <Input
                    inputMode="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Servicio</Label>
              <Select value={serviceId} onValueChange={handleService}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar servicio" />
                </SelectTrigger>
                <SelectContent>
                  {data.services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} · ${s.price}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Precio</Label>
              <Input
                type="number"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Precio del servicio"
              />
            </div>
          </div>

          {barbers.length > 1 && (
            <div className="space-y-2">
              <Label>Barbero</Label>
              <Select value={barberId} onValueChange={setBarberId}>
                <SelectTrigger>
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
          )}

          <div className="space-y-2">
            <Label>Notas (opcional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Spinner /> : <Scissors className="h-4 w-4" />} Registrar corte
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
