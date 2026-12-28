"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarDays,
  Clock,
  X,
  Check,
  Play,
  Flag,
  Ban,
  UserX,
  Pencil,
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
  rescheduleAppointmentAction,
  setAppointmentStatusAction,
  completeAppointmentAction,
  getAgendaSlotsAction,
  getDayFreeSlotsAction,
} from "@/lib/actions/appointments";

type FreeSlotDto = { startsAt: string; endsAt: string; barberId: string };
type CreatePrefill = {
  date: string;
  time: string;
  barberId: string;
  durationMin: number;
};

type Appt = {
  id: string;
  customerId: string;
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
  defaultDurationMin: number;
  appointments: Appt[];
  barbers: { id: string; name: string; active: boolean; isPrimary: boolean }[];
  services: { id: string; name: string; durationMin: number; price: number }[];
  customers: { id: string; name: string; dni: string }[];
};

const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const STATUS_ORDER: AppointmentStatus[] = [
  "IN_PROGRESS",
  "CONFIRMED",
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
  const [createPrefill, setCreatePrefill] = useState<CreatePrefill | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [boardDuration, setBoardDuration] = useState(data.defaultDurationMin);
  const [boardVersion, setBoardVersion] = useState(0);

  const filtered = useMemo(() => {
    return data.appointments.filter(
      (a) =>
        (barberFilter === "all" || a.barberId === barberFilter) &&
        (statusFilter === "all" || a.status === statusFilter),
    );
  }, [data.appointments, barberFilter, statusFilter]);

  const selectedFilterBarber =
    barberFilter !== "all"
      ? data.barbers.find((b) => b.id === barberFilter)
      : null;
  const boardBarberInactive =
    !!selectedFilterBarber && !selectedFilterBarber.active;

  const {
    slots: freeSlots,
    loading: freeLoading,
    error: freeError,
  } = useDayFreeSlots({
    enabled:
      data.view === "day" && !boardBarberInactive && statusFilter === "all",
    date: data.date,
    durationMin: boardDuration,
    barberId: barberFilter === "all" ? undefined : barberFilter,
    version: boardVersion,
  });

  function openCreateAt(slot: FreeSlotDto) {
    setCreatePrefill({
      date: data.date,
      time: formatTime24(slot.startsAt),
      barberId: slot.barberId,
      durationMin: boardDuration,
    });
    setCreateOpen(true);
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
      setBoardVersion((v) => v + 1);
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
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Agenda</h1>
          <span className="text-sm text-muted-foreground capitalize">{viewTitle}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => shiftDate(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate(data.view, toDateKey(new Date()))}>
            Hoy
          </Button>
          <Button variant="outline" size="sm" onClick={() => shiftDate(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Controles */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border p-1">
          {(["day", "week", "month"] as const).map((v) => (
            <button
              key={v}
              onClick={() => navigate(v, data.date)}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-medium capitalize transition-colors",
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
            className="h-9 rounded-md border border-input bg-card px-3 text-sm"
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
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="all">Todos los estados</option>
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {APPOINTMENT_STATUS[s]}
            </option>
          ))}
        </select>

        {data.view === "day" && (
          <div className="flex h-9 items-center gap-1.5 rounded-md border border-input bg-card px-2.5">
            <Label
              htmlFor="board-duration"
              className="whitespace-nowrap text-xs font-normal text-muted-foreground"
            >
              Calcular cada
            </Label>
            <input
              id="board-duration"
              type="number"
              min={5}
              max={480}
              step={5}
              value={boardDuration || ""}
              onChange={(e) =>
                setBoardDuration(e.target.value === "" ? 0 : Number(e.target.value))
              }
              className="h-7 w-14 bg-transparent text-sm font-medium outline-none"
            />
            <span className="text-xs text-muted-foreground">min</span>
          </div>
        )}

        <div className="ml-auto">
          <Button
            onClick={() => {
              setCreatePrefill(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Nuevo turno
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
        <DayBoard
          appointments={filtered}
          freeSlots={statusFilter === "all" ? freeSlots : []}
          freeLoading={freeLoading}
          freeError={freeError}
          durationMin={boardDuration}
          freeDisabled={boardBarberInactive}
          barbers={data.barbers}
          showFreeBarber={
            data.isAdmin &&
            barberFilter === "all" &&
            data.barbers.filter((b) => b.active).length > 1
          }
          onSelect={setSelected}
          onCreateAt={openCreateAt}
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
              </div>

              {selected.notes && (
                <p className="rounded-md bg-muted p-3 text-sm">{selected.notes}</p>
              )}

              <DialogFooter className="flex-wrap">
                {selected.status === "PENDING" && (
                  <Button size="sm" onClick={() => act(() => setAppointmentStatusAction({ id: selected.id, status: "CONFIRMED" }))}>
                    <Check className="h-4 w-4" /> Confirmar
                  </Button>
                )}
                {(selected.status === "PENDING" || selected.status === "CONFIRMED") && (
                  <Button size="sm" variant="secondary" onClick={() => act(() => setAppointmentStatusAction({ id: selected.id, status: "IN_PROGRESS" }))}>
                    <Play className="h-4 w-4" /> En atención
                  </Button>
                )}
                {selected.status !== "COMPLETED" &&
                  selected.status !== "CANCELLED" &&
                  selected.status !== "NO_SHOW" && (
                    <>
                      <Button size="sm" onClick={() => setFinishOpen(true)}>
                        <Flag className="h-4 w-4" /> Finalizar
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setEditOpen(true); }}>
                        <Pencil className="h-4 w-4" /> Editar
                      </Button>
                    </>
                  )}
                {selected.status !== "COMPLETED" && selected.status !== "CANCELLED" && (
                  <Button size="sm" variant="outline" onClick={() => act(() => setAppointmentStatusAction({ id: selected.id, status: "NO_SHOW" }))}>
                    <UserX className="h-4 w-4" /> Ausente
                  </Button>
                )}
                {selected.status !== "COMPLETED" && selected.status !== "CANCELLED" && (
                  <Button size="sm" variant="destructive" onClick={() => act(() => setAppointmentStatusAction({ id: selected.id, status: "CANCELLED" }))}>
                    <X className="h-4 w-4" /> Cancelar
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <CreateDialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) setCreatePrefill(null);
        }}
        data={data}
        prefill={createPrefill}
        onDone={() => {
          setCreateOpen(false);
          setCreatePrefill(null);
          setBoardVersion((v) => v + 1);
          router.refresh();
        }}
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
        onFinish={async (serviceId, price) => {
          if (!selected) return;
          const r = await completeAppointmentAction({ id: selected.id, serviceId, price });
          if (r.ok) {
            toast.success(r.data?.rewardCreated ? "Corte finalizado ¡y premio generado!" : "Corte finalizado");
            setFinishOpen(false);
            setSelected(null);
            setBoardVersion((v) => v + 1);
            router.refresh();
          } else toast.error(r.error ?? "Error");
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

/** Tablero del día: turnos agendados y bloques libres ordenados cronológicamente. */
function DayBoard({
  appointments,
  freeSlots,
  freeLoading,
  freeError,
  durationMin,
  freeDisabled,
  barbers,
  showFreeBarber,
  onSelect,
  onCreateAt,
}: {
  appointments: Appt[];
  freeSlots: FreeSlotDto[];
  freeLoading: boolean;
  freeError: string | null;
  durationMin: number;
  freeDisabled: boolean;
  barbers: { id: string; name: string; active: boolean; isPrimary: boolean }[];
  showFreeBarber: boolean;
  onSelect: (a: Appt) => void;
  onCreateAt: (slot: FreeSlotDto) => void;
}) {
  const durationValid =
    Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;

  const items = useMemo(() => {
    type Item =
      | { kind: "appt"; key: string; at: number; appt: Appt }
      | { kind: "free"; key: string; at: number; slot: FreeSlotDto };
    const list: Item[] = [];
    for (const a of appointments) {
      list.push({
        kind: "appt",
        key: `a-${a.id}`,
        at: new Date(a.startsAt).getTime(),
        appt: a,
      });
    }
    for (const s of freeSlots) {
      list.push({
        kind: "free",
        key: `f-${s.startsAt}-${s.barberId}`,
        at: new Date(s.startsAt).getTime(),
        slot: s,
      });
    }
    list.sort(
      (x, y) =>
        x.at - y.at ||
        (x.kind === y.kind ? 0 : x.kind === "appt" ? -1 : 1),
    );
    return list;
  }, [appointments, freeSlots]);

  const barberName = (id: string) =>
    barbers.find((b) => b.id === id)?.name ?? "";

  return (
    <div className="space-y-3">
      {freeError && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
          {freeError}
        </p>
      )}

      {!durationValid ? (
        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          Ingresá un valor entre 5 y 480 minutos en "Calcular cada" para ver los
          horarios.
        </div>
      ) : items.length === 0 && !freeLoading ? (
        <div className="rounded-xl border border-dashed py-16 text-center text-sm text-muted-foreground">
          {freeDisabled
            ? "El barbero seleccionado está inactivo: no hay horarios libres para agendar."
            : "No hay horarios ni turnos para esta fecha."}
        </div>
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {items.map((item) => (
            <div key={item.key} className="flex items-stretch gap-2">
              <div className="w-12 shrink-0 pt-2.5 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                {formatTime24(item.at)}
              </div>
              {item.kind === "appt" ? (
                <div className="min-w-0 flex-1">
                  <ApptCard a={item.appt} onSelect={onSelect} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onCreateAt(item.slot)}
                  className="group flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-dashed border-input px-3 py-2 text-left transition-colors hover:border-brand/60 hover:bg-brand/5"
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground group-hover:text-brand">
                    <Plus className="h-4 w-4" /> Libre
                    <span className="text-xs font-normal text-muted-foreground">
                      · Agendar
                    </span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {formatTime24(item.slot.startsAt)} –{" "}
                    {formatTime24(item.slot.endsAt)}
                    {showFreeBarber && barberName(item.slot.barberId)
                      ? ` · ${barberName(item.slot.barberId)}`
                      : ""}
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {freeLoading && (
        <div className="flex items-center justify-center gap-2 py-2 text-xs text-muted-foreground">
          <Spinner /> Actualizando horarios...
        </div>
      )}
    </div>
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

  useEffect(() => {
    const validDuration =
      Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
    if (!enabled || !date || !validDuration) {
      setSlots([]);
      setLoading(false);
      setError(null);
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
  }, [enabled, date, durationMin, barberId, version]);

  return { slots, loading, error };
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
    <div className="grid gap-3 md:grid-cols-7">
      {days.map((d) => {
        const key = toDateKey(d);
        const list = appointments.filter((a) => a.startsAt.slice(0, 10) === key);
        const today = key === toDateKey(new Date());
        return (
          <div key={key} className="min-h-[120px] rounded-lg border bg-card p-2">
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
    <div className="rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((n) => (
          <div key={n} className="p-2 text-center text-xs font-medium uppercase text-muted-foreground">
            {n}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="min-h-[90px] border-b border-r" />;
          const key = toDateKey(d);
          const list = appointments.filter((a) => a.startsAt.slice(0, 10) === key);
          const today = key === toDateKey(new Date());
          return (
            <button
              key={i}
              onClick={() => onNavigate(key)}
              className="min-h-[90px] border-b border-r p-1.5 text-left transition-colors hover:bg-accent"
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

  useEffect(() => {
    const validDuration =
      Number.isInteger(durationMin) && durationMin >= 5 && durationMin <= 480;
    if (!enabled || !barberId || !date || !validDuration) {
      setSlots([]);
      setLoading(false);
      setError(null);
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
  }, [enabled, barberId, date, durationMin, excludeId]);

  return { slots, loading, error };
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
          className="h-9 w-20"
        />
        <div className="flex flex-wrap gap-1">
          {DURATION_PRESETS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs transition-colors",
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

/** Tarjetas de horarios disponibles para el turno. */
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
  const selectedAvailable =
    !!value && slots.some((s) => formatTime24(s.startsAt) === value);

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
          No hay horarios disponibles para esa fecha, duración y barbero.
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
                  "rounded-lg border px-2 py-1.5 text-left transition-colors",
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

      {value && !loading && !error && !selectedAvailable && (
        <p className="text-xs text-destructive">
          El horario {value} no está disponible con esta duración (se superpone con
          otro turno o queda fuera del horario de atención). Elegí otro.
        </p>
      )}
    </div>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  data,
  prefill,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: AgendaData;
  prefill: CreatePrefill | null;
  onDone: () => void;
}) {
  const defaultBarberId = data.isAdmin
    ? (data.barbers.find((b) => b.isPrimary && b.active)?.id ??
      data.barbers.find((b) => b.active)?.id ??
      "")
    : (data.barberScopeId ?? "");

  const [customerId, setCustomerId] = useState("");
  const [newCustomerMode, setNewCustomerMode] = useState(false);
  const [newName, setNewName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [newDni, setNewDni] = useState("");
  const [newWhatsapp, setNewWhatsapp] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState(defaultBarberId);
  const [date, setDate] = useState(data.date);
  const [durationMin, setDurationMin] = useState(data.defaultDurationMin);
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const barbers = data.isAdmin
    ? data.barbers.filter((b) => b.active)
    : data.barbers.filter((b) => b.id === data.barberScopeId);

  useEffect(() => {
    if (!open) return;
    // Con prefill (click en un bloque libre) se agenda directo en ese horario.
    setTime(prefill?.time ?? "");
    setDate(prefill?.date ?? data.date);
    setServiceId("");
    setBarberId(prefill?.barberId ?? defaultBarberId);
    setDurationMin(prefill?.durationMin ?? data.defaultDurationMin);
  }, [open, prefill, data.date, data.defaultDurationMin, defaultBarberId]);

  const {
    slots,
    loading: slotsLoading,
    error: slotsError,
  } = useAgendaSlots({
    enabled: open,
    barberId,
    date,
    durationMin,
    includeTime: time || undefined,
  });
  const slotValid = !!time && slots.some((s) => formatTime24(s.startsAt) === time);

  function handleServiceChange(id: string) {
    setServiceId(id);
    const svc = data.services.find((s) => s.id === id);
    if (svc) setDurationMin(svc.durationMin);
  }

  async function submit() {
    if (!serviceId || !barberId) {
      toast.error("Completá servicio, barbero y fecha");
      return;
    }
    if (!Number.isInteger(durationMin) || durationMin < 5 || durationMin > 480) {
      toast.error("La duración debe estar entre 5 y 480 minutos");
      return;
    }
    if (!time || !slotValid) {
      toast.error("Elegí un horario disponible");
      return;
    }
    if (newCustomerMode) {
      if (!newName || !newLastName || !newDni) {
        toast.error("Completá los datos del nuevo cliente");
        return;
      }
    } else if (!customerId) {
      toast.error("Seleccioná un cliente o registralo");
      return;
    }

    setBusy(true);
    const r = await createAppointmentAction({
      customerId: newCustomerMode ? undefined : customerId,
      newCustomer: newCustomerMode
        ? {
            name: newName,
            lastName: newLastName,
            dni: newDni,
            whatsapp: newWhatsapp || undefined,
          }
        : undefined,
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
      setTime("");
      onDone();
    } else toast.error(r.error ?? "Error");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo turno</DialogTitle>
          <DialogDescription>Asignar un turno manualmente.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Cliente</Label>
              <button
                type="button"
                onClick={() => setNewCustomerMode((v) => !v)}
                className="text-xs font-medium text-primary hover:underline"
              >
                {newCustomerMode ? "Seleccionar existente" : "+ Registrar nuevo cliente"}
              </button>
            </div>

            {newCustomerMode ? (
              <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Nombre</Label>
                  <Input value={newName} onChange={(e) => setNewName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Apellido</Label>
                  <Input value={newLastName} onChange={(e) => setNewLastName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">DNI</Label>
                  <Input value={newDni} onChange={(e) => setNewDni(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">WhatsApp (opcional)</Label>
                  <Input value={newWhatsapp} onChange={(e) => setNewWhatsapp(e.target.value)} />
                </div>
              </div>
            ) : (
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger><SelectValue placeholder="Seleccionar cliente" /></SelectTrigger>
                <SelectContent>
                  {data.customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name} · {c.dni}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Servicio</Label>
              <Select value={serviceId} onValueChange={handleServiceChange}>
                <SelectTrigger><SelectValue placeholder="Seleccionar servicio" /></SelectTrigger>
                <SelectContent>
                  {data.services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name} ({s.durationMin} min)</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {barbers.length > 0 && (
              <div className="space-y-2">
                <Label>Barbero</Label>
                <Select value={barberId} onValueChange={setBarberId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {barbers.map((b) => (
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
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <DurationField value={durationMin} onChange={setDurationMin} />
          </div>

          <SlotGrid
            slots={slots}
            loading={slotsLoading}
            error={slotsError}
            value={time}
            onChange={setTime}
          />

          <div className="space-y-2">
            <Label>Observaciones</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit} disabled={busy || slotsLoading || !slotValid}>
            {busy ? <Spinner /> : null} Crear
          </Button>
        </DialogFooter>
      </DialogContent>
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
  const slotValid = !!time && slots.some((s) => formatTime24(s.startsAt) === time);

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
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <DurationField value={durationMin} onChange={setDurationMin} />
          </div>

          <SlotGrid
            slots={slots}
            loading={slotsLoading}
            error={slotsError}
            value={time}
            onChange={setTime}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={slotsLoading || !slotValid}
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
  onFinish: (serviceId: string, price: number) => void;
}) {
  const [serviceId, setServiceId] = useState("");
  const [price, setPrice] = useState("");
  useEffect(() => {
    if (appt) {
      setServiceId(appt.serviceId);
      setPrice(String(appt.price));
    }
  }, [appt]);

  if (!appt) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Finalizar corte</DialogTitle>
          <DialogDescription>
            Registrar el corte y sumar un sello de fidelización.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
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
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => onFinish(serviceId, Number(price))} disabled={busy}>
            {busy ? <Spinner /> : null} Finalizar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
