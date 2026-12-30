"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload, Trash2, Plus, Save, Check } from "lucide-react";
import {
  updateIdentityAction,
  updateLogoAction,
  removeLogoAction,
  updateAppearanceAction,
  updateAgendaAction,
  updateLoyaltyAction,
  saveWorkingHours,
  deleteWorkingHours,
  createScheduleBlock,
  deleteScheduleBlock,
} from "@/lib/actions/settings";
import { minutesToTime, timeToMinutes, cn } from "@/lib/utils";
import { DAY_NAMES, DAY_NAMES_SHORT } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QrSection } from "@/components/qr-section";

type TenantData = {
  name: string;
  phone: string;
  whatsapp: string;
  address: string;
  logoUrl: string | null;
};
type SettingsData = {
  theme: string;
  accentColor: string;
  slotDurationMin: number;
  slotGapMin: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  autoConfirmPublic: boolean;
  stampsPerReward: number;
};
type WH = {
  id: string;
  barberId: string | null;
  dayOfWeek: number;
  openMinutes: number;
  closeMinutes: number;
  breakStartMinutes: number | null;
  breakEndMinutes: number | null;
};
type Block = {
  id: string;
  type: string;
  date: string;
  startMinutes: number | null;
  endMinutes: number | null;
  reason: string | null;
  barberId: string | null;
};

export function SettingsClient({
  tenant,
  settings,
  modality,
  workingHours,
  blocks,
  barbers,
  fidelityUrl,
}: {
  tenant: TenantData;
  settings: SettingsData;
  modality: string;
  workingHours: WH[];
  blocks: Block[];
  barbers: { id: string; name: string }[];
  fidelityUrl: string;
}) {
  const router = useRouter();

  useEffect(() => {
    document.documentElement.style.setProperty("--brand", settings.accentColor);
  }, [settings.accentColor]);

  return (
    <Tabs defaultValue="identity">
      <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start gap-1 sm:w-auto sm:justify-center">
        <TabsTrigger value="identity">Identidad</TabsTrigger>
        <TabsTrigger value="appearance">Apariencia</TabsTrigger>
        <TabsTrigger value="agenda">Agenda</TabsTrigger>
        <TabsTrigger value="hours">Horarios</TabsTrigger>
        <TabsTrigger value="blocks">Bloqueos</TabsTrigger>
        <TabsTrigger value="loyalty">Fidelización</TabsTrigger>
        <TabsTrigger value="qr">QR</TabsTrigger>
      </TabsList>

      <TabsContent value="identity">
        <IdentitySection tenant={tenant} onDone={() => router.refresh()} />
      </TabsContent>
      <TabsContent value="appearance">
        <AppearanceSection settings={settings} />
      </TabsContent>
      <TabsContent value="agenda">
        <AgendaSection settings={settings} onDone={() => router.refresh()} />
      </TabsContent>
      <TabsContent value="hours">
        <HoursSection
          workingHours={workingHours}
          barbers={barbers}
          modality={modality}
          onDone={() => router.refresh()}
        />
      </TabsContent>
      <TabsContent value="blocks">
        <BlocksSection
          blocks={blocks}
          barbers={barbers}
          modality={modality}
          onDone={() => router.refresh()}
        />
      </TabsContent>
      <TabsContent value="loyalty">
        <LoyaltySection settings={settings} onDone={() => router.refresh()} />
      </TabsContent>
      <TabsContent value="qr">
        <QrSection url={fidelityUrl} />
      </TabsContent>
    </Tabs>
  );
}

function IdentitySection({ tenant, onDone }: { tenant: TenantData; onDone: () => void }) {
  const [form, setForm] = useState({
    name: tenant.name,
    phone: tenant.phone,
    whatsapp: tenant.whatsapp,
    address: tenant.address,
  });
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await updateIdentityAction(form);
    setBusy(false);
    if (r.ok) {
      toast.success("Identidad actualizada");
      onDone();
    } else toast.error(r.error);
  }

  async function onLogo(file: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("El archivo debe ser una imagen.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setLogoBusy(true);
      const r = await updateLogoAction(String(reader.result));
      setLogoBusy(false);
      if (r.ok) {
        toast.success("Logo actualizado");
        onDone();
      } else toast.error(r.error);
    };
    reader.readAsDataURL(file);
  }

  async function removeLogo() {
    setLogoBusy(true);
    const r = await removeLogoAction();
    setLogoBusy(false);
    if (r.ok) {
      toast.success("Logo eliminado");
      onDone();
    } else toast.error(r.error);
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Identidad del negocio</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
            {tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tenant.logoUrl} alt="Logo" className="h-full w-full object-cover" />
            ) : (
              <span className="text-xs text-muted-foreground">Sin logo</span>
            )}
          </div>
          <div className="space-y-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
              {logoBusy ? <Spinner /> : <Upload className="h-4 w-4" />} Subir logo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onLogo(e.target.files[0])}
              />
            </label>
            {tenant.logoUrl && (
              <Button variant="outline" size="sm" onClick={removeLogo} disabled={logoBusy}>
                <Trash2 className="h-4 w-4" /> Eliminar
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Nombre comercial</Label>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Teléfono</Label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label>WhatsApp</Label>
            <Input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Dirección</Label>
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
        <Button onClick={save} disabled={busy}>
          {busy ? <Spinner /> : <Save className="h-4 w-4" />} Guardar cambios
        </Button>
      </CardContent>
    </Card>
  );
}

function AppearanceSection({ settings }: { settings: SettingsData }) {
  const [theme, setTheme] = useState(settings.theme);
  const [accent, setAccent] = useState(settings.accentColor);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await updateAppearanceAction({ theme: theme as "dark" | "light", accentColor: accent });
    setBusy(false);
    if (r.ok) toast.success("Apariencia actualizada");
    else toast.error(r.error);
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Apariencia</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Tema</Label>
          <div className="flex gap-2">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={
                  "flex-1 rounded-lg border px-3 py-2 text-sm font-medium capitalize transition-colors " +
                  (theme === t ? "border-brand bg-brand/15 text-brand" : "border-input hover:bg-accent")
                }
              >
                {t === "dark" ? "Oscuro" : "Claro"}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Label>Color de acento</Label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={accent}
              onChange={(e) => {
                setAccent(e.target.value);
                document.documentElement.style.setProperty("--brand", e.target.value);
              }}
              className="h-10 w-14 cursor-pointer rounded border"
            />
            <span className="font-mono text-sm">{accent}</span>
          </div>
        </div>
        <Button onClick={save} disabled={busy}>
          {busy ? <Spinner /> : <Save className="h-4 w-4" />} Guardar
        </Button>
      </CardContent>
    </Card>
  );
}

function AgendaSection({
  settings,
  onDone,
}: {
  settings: SettingsData;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    slotDurationMin: settings.slotDurationMin,
    slotGapMin: settings.slotGapMin,
    minAdvanceHours: settings.minAdvanceHours,
    maxAdvanceDays: settings.maxAdvanceDays,
    autoConfirmPublic: settings.autoConfirmPublic,
  });
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await updateAgendaAction(form);
    setBusy(false);
    if (r.ok) {
      toast.success("Agenda actualizada");
      onDone();
    } else toast.error(r.error);
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Configuración de agenda</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Duración de turnos (min)</Label>
            <Input type="number" value={form.slotDurationMin} onChange={(e) => setForm({ ...form, slotDurationMin: Number(e.target.value) })} />
          </div>
          <div className="space-y-2">
            <Label>Tiempo entre turnos (min)</Label>
            <Input type="number" value={form.slotGapMin} onChange={(e) => setForm({ ...form, slotGapMin: Number(e.target.value) })} />
          </div>
          <div className="space-y-2">
            <Label>Anticipación mínima (horas)</Label>
            <Input type="number" value={form.minAdvanceHours} onChange={(e) => setForm({ ...form, minAdvanceHours: Number(e.target.value) })} />
          </div>
          <div className="space-y-2">
            <Label>Anticipación máxima (días)</Label>
            <Input type="number" value={form.maxAdvanceDays} onChange={(e) => setForm({ ...form, maxAdvanceDays: Number(e.target.value) })} />
          </div>
        </div>
        <div className="flex items-center justify-between rounded-lg border p-3">
          <div>
            <div className="text-sm font-medium">Confirmación automática</div>
            <div className="text-xs text-muted-foreground">
              Las reservas online quedan confirmadas al instante.
            </div>
          </div>
          <Switch
            checked={form.autoConfirmPublic}
            onCheckedChange={(v) => setForm({ ...form, autoConfirmPublic: v })}
          />
        </div>
        <Button onClick={save} disabled={busy}>
          {busy ? <Spinner /> : <Save className="h-4 w-4" />} Guardar
        </Button>
      </CardContent>
    </Card>
  );
}

function LoyaltySection({ settings, onDone }: { settings: SettingsData; onDone: () => void }) {
  const [stamps, setStamps] = useState(settings.stampsPerReward);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await updateLoyaltyAction({ stampsPerReward: stamps });
    setBusy(false);
    if (r.ok) {
      toast.success("Fidelización actualizada");
      onDone();
    } else toast.error(r.error);
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Fidelización</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Sellos para un corte gratis</Label>
          <Input type="number" min={1} max={20} value={stamps} onChange={(e) => setStamps(Number(e.target.value))} />
        </div>
        <Button onClick={save} disabled={busy}>
          {busy ? <Spinner /> : <Save className="h-4 w-4" />} Guardar
        </Button>
      </CardContent>
    </Card>
  );
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DEFAULT_OPEN_MIN = 9 * 60;
const DEFAULT_CLOSE_MIN = 18 * 60;

function HoursSection({
  workingHours,
  barbers,
  modality,
  onDone,
}: {
  workingHours: WH[];
  barbers: { id: string; name: string }[];
  modality: string;
  onDone: () => void;
}) {
  const [barberId, setBarberId] = useState<string>("");
  const [busyDay, setBusyDay] = useState<number | null>(null);

  // Cuando llegan los datos actualizados del servidor (o cambia el barbero),
  // se limpia el estado de carga.
  useEffect(() => {
    setBusyDay(null);
  }, [workingHours, barberId]);

  // Respaldo por si el refresco no cambia las props.
  useEffect(() => {
    if (busyDay === null) return;
    const t = setTimeout(() => setBusyDay(null), 8000);
    return () => clearTimeout(t);
  }, [busyDay]);

  const scoped = workingHours.filter((w) => (w.barberId ?? "") === barberId);
  const rowFor = (day: number) => scoped.find((w) => w.dayOfWeek === day);
  const activeDays = DAY_ORDER.filter((day) => !!rowFor(day));
  const isBarberScope = barberId !== "";
  const anyBusy = busyDay !== null;

  async function saveRow(day: number, data: { open: string; close: string; breakStart: string; breakEnd: string }) {
    setBusyDay(day);
    const r = await saveWorkingHours({
      id: rowFor(day)?.id,
      barberId: barberId || null,
      dayOfWeek: day,
      openMinutes: timeToMinutes(data.open),
      closeMinutes: timeToMinutes(data.close),
      breakStartMinutes: data.breakStart ? timeToMinutes(data.breakStart) : undefined,
      breakEndMinutes: data.breakEnd ? timeToMinutes(data.breakEnd) : undefined,
    });
    if (r.ok) {
      toast.success("Horario guardado");
      onDone();
    } else {
      setBusyDay(null);
      toast.error(r.error);
    }
  }

  async function toggleDay(day: number) {
    const row = rowFor(day);
    setBusyDay(day);
    const r = row
      ? await deleteWorkingHours(row.id)
      : await saveWorkingHours({
          barberId: barberId || null,
          dayOfWeek: day,
          openMinutes: DEFAULT_OPEN_MIN,
          closeMinutes: DEFAULT_CLOSE_MIN,
        });
    if (r.ok) {
      toast.success(
        row
          ? `${DAY_NAMES[day]} desactivado`
          : `${DAY_NAMES[day]} activado (09:00 a 18:00)`,
      );
      onDone();
    } else {
      setBusyDay(null);
      toast.error(r.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Horarios de atención</CardTitle>
        <CardDescription>
          Elegí los días que trabaja {isBarberScope ? "el barbero" : "la barbería"} y
          el horario de cada día.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {modality === "MULTIPLE" && (
          <div className="space-y-2">
            <Label>Barbero (vacío = horario general)</Label>
            <Select value={barberId} onValueChange={setBarberId}>
              <SelectTrigger><SelectValue placeholder="General" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">General</SelectItem>
                {barbers.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-2.5 rounded-lg border bg-card/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>
              Días que trabaja {isBarberScope ? "el barbero" : "la barbería"}
            </Label>
            <span className="text-xs text-muted-foreground">
              {activeDays.length} de 7 días activos
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAY_ORDER.map((day) => {
              const active = !!rowFor(day);
              const busy = busyDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${active ? "Desactivar" : "Activar"} ${DAY_NAMES[day]}`}
                  disabled={anyBusy}
                  onClick={() => toggleDay(day)}
                  className={cn(
                    "flex h-10 min-w-[68px] items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    active
                      ? "border-brand bg-brand text-brand-foreground shadow-sm"
                      : "border-dashed border-border text-muted-foreground hover:border-brand/50 hover:text-foreground",
                  )}
                >
                  {busy ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : active ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                  {DAY_NAMES_SHORT[day]}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {isBarberScope
              ? "Los días sin horario propio de este barbero usan el horario general."
              : "Tocá un día para activarlo o desactivarlo. Los días desactivados no se ofrecen para agendar turnos."}
          </p>
        </div>

        {activeDays.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            {isBarberScope
              ? "Este barbero no tiene horario propio; se usa el horario general."
              : "No hay días activados. Activá al menos un día para poder agendar turnos."}
          </div>
        ) : (
          <div className="space-y-3">
            {activeDays.map((day) => (
              <DayRow
                key={`${barberId || "general"}-${day}-${rowFor(day)?.id ?? "none"}`}
                name={DAY_NAMES[day]}
                row={rowFor(day)!}
                busy={busyDay === day}
                disabled={anyBusy}
                onSave={(data) => saveRow(day, data)}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DayRow({
  name,
  row,
  busy,
  disabled,
  onSave,
}: {
  name: string;
  row: WH;
  busy: boolean;
  disabled: boolean;
  onSave: (d: { open: string; close: string; breakStart: string; breakEnd: string }) => void;
}) {
  const [open, setOpen] = useState(minutesToTime(row.openMinutes));
  const [close, setClose] = useState(minutesToTime(row.closeMinutes));
  const [breakStart, setBreakStart] = useState(row.breakStartMinutes != null ? minutesToTime(row.breakStartMinutes) : "");
  const [breakEnd, setBreakEnd] = useState(row.breakEndMinutes != null ? minutesToTime(row.breakEndMinutes) : "");

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{name}</span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onSave({ open, close, breakStart, breakEnd })}
          disabled={disabled}
          className="min-w-[88px]"
        >
          {busy ? <Spinner /> : "Guardar"}
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">Apertura</span>
          <Input
            type="time"
            aria-label={`Apertura ${name}`}
            value={open}
            onChange={(e) => setOpen(e.target.value)}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">Cierre</span>
          <Input
            type="time"
            aria-label={`Cierre ${name}`}
            value={close}
            onChange={(e) => setClose(e.target.value)}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">Inicio descanso</span>
          <Input
            type="time"
            aria-label={`Inicio del descanso ${name}`}
            value={breakStart}
            onChange={(e) => setBreakStart(e.target.value)}
            className="w-full"
          />
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">Fin descanso</span>
          <Input
            type="time"
            aria-label={`Fin del descanso ${name}`}
            value={breakEnd}
            onChange={(e) => setBreakEnd(e.target.value)}
            className="w-full"
          />
        </div>
      </div>
    </div>
  );
}

function BlocksSection({
  blocks,
  barbers,
  modality,
  onDone,
}: {
  blocks: Block[];
  barbers: { id: string; name: string }[];
  modality: string;
  onDone: () => void;
}) {
  const [type, setType] = useState("BLOCK");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [barberId, setBarberId] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!date) {
      toast.error("Seleccioná una fecha");
      return;
    }
    setBusy(true);
    const r = await createScheduleBlock({
      type: type as "BLOCK" | "DAY_OFF" | "VACATION",
      date,
      startMinutes: type === "BLOCK" && start ? timeToMinutes(start) : undefined,
      endMinutes: type === "BLOCK" && end ? timeToMinutes(end) : undefined,
      reason: reason || undefined,
      barberId: barberId || null,
    });
    setBusy(false);
    if (r.ok) {
      toast.success("Bloqueo creado");
      onDone();
    } else toast.error(r.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bloqueos, feriados y vacaciones</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label>Tipo</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="BLOCK">Bloqueo de horario</SelectItem>
                <SelectItem value="DAY_OFF">Día feriado</SelectItem>
                <SelectItem value="VACATION">Vacaciones</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Fecha</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {type === "BLOCK" && (
            <>
              <div className="space-y-1">
                <Label>Desde</Label>
                <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Hasta</Label>
                <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </>
          )}
          {modality === "MULTIPLE" && (
            <div className="space-y-1">
              <Label>Barbero</Label>
              <Select value={barberId} onValueChange={setBarberId}>
                <SelectTrigger><SelectValue placeholder="General" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">General</SelectItem>
                  {barbers.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label>Motivo</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Opcional" />
          </div>
          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <Button onClick={create} disabled={busy} className="w-full sm:w-auto">
              {busy ? <Spinner /> : <Plus className="h-4 w-4" />} Agregar
            </Button>
          </div>
        </div>

        {blocks.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin bloqueos programados.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {blocks.map((b) => (
              <div key={b.id} className="flex items-start justify-between gap-2 px-3 py-2.5 text-sm sm:items-center">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{b.date}</span>
                  <Badge variant={b.type === "BLOCK" ? "warning" : "muted"}>
                    {b.type === "BLOCK" ? "Bloqueo" : b.type === "DAY_OFF" ? "Feriado" : "Vacaciones"}
                  </Badge>
                  {b.startMinutes != null && b.endMinutes != null && (
                    <span className="text-muted-foreground">
                      {minutesToTime(b.startMinutes)}–{minutesToTime(b.endMinutes)}
                    </span>
                  )}
                  {b.reason && <span className="break-words text-muted-foreground">· {b.reason}</span>}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0"
                  onClick={async () => {
                    const r = await deleteScheduleBlock(b.id);
                    if (r.ok) {
                      toast.success("Bloqueo eliminado");
                      onDone();
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
