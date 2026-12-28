"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Search } from "lucide-react";
import { registerPublicCustomerAction, requestStampAction } from "@/lib/actions/public";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Entrada a la tarjeta: registrarse o ingresar con DNI. */
export function FidelityEntry({ slug }: { slug: string }) {
  const [mode, setMode] = useState<"existing" | "new">("existing");

  return (
    <div className="mt-6">
      <div className="mx-auto grid max-w-sm grid-cols-2 gap-2">
        <button
          onClick={() => setMode("existing")}
          className={cn(
            "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "existing"
              ? "border-brand bg-brand/10 text-brand"
              : "hover:bg-accent",
          )}
        >
          <Search className="h-4 w-4" /> Ya soy cliente
        </button>
        <button
          onClick={() => setMode("new")}
          className={cn(
            "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
            mode === "new"
              ? "border-brand bg-brand/10 text-brand"
              : "hover:bg-accent",
          )}
        >
          <UserPlus className="h-4 w-4" /> Registrarme
        </button>
      </div>

      <div className="mx-auto mt-6 max-w-sm">
        {mode === "existing" ? (
          <div>
            <p className="text-center text-sm text-muted-foreground">
              Ingresá tu DNI para ver tus sellos y premios.
            </p>
            <form method="GET" className="mt-3 flex gap-2">
              <input
                name="dni"
                placeholder="DNI"
                className="h-10 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                required
              />
              <button
                type="submit"
                className="rounded-md bg-brand px-4 text-sm font-medium text-brand-foreground hover:bg-brand/90"
              >
                Buscar
              </button>
            </form>
          </div>
        ) : (
          <div>
            <p className="text-center text-sm text-muted-foreground">
              Registrate para empezar a sumar sellos.
            </p>
            <RegisterForm slug={slug} />
          </div>
        )}
      </div>
    </div>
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

  async function submit() {
    if (!name || !lastName || !dni) {
      toast.error("Completá nombre, apellido y DNI");
      return;
    }
    setBusy(true);
    const r = await registerPublicCustomerAction({
      slug,
      name,
      lastName,
      dni,
      whatsapp: whatsapp || undefined,
    });
    setBusy(false);
    if (r.ok && r.data) {
      router.push(`/b/${slug}/fidelizacion?dni=${encodeURIComponent(r.data.dni)}`);
    } else if (!r.ok) toast.error(r.error);
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Nombre</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Apellido</Label>
          <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>DNI</Label>
          <Input value={dni} onChange={(e) => setDni(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>WhatsApp (opcional)</Label>
          <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
        </div>
      </div>
      <Button className="w-full" onClick={submit} disabled={busy}>
        {busy ? <Spinner /> : null} Registrarme
      </Button>
    </div>
  );
}

/** El cliente solicita un sello (el barbero lo confirma). */
export function StampRequestForm({
  slug,
  dni,
  name,
  lastName,
  services,
}: {
  slug: string;
  dni: string;
  name: string;
  lastName: string;
  services: { id: string; name: string }[];
}) {
  const [serviceId, setServiceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!serviceId) {
      toast.error("Seleccioná un servicio");
      return;
    }
    setBusy(true);
    const r = await requestStampAction({
      slug,
      dni,
      name,
      lastName,
      serviceId,
    });
    setBusy(false);
    if (r.ok) {
      setSent(true);
      toast.success("Solicitud enviada");
    } else toast.error(r.error);
  }

  if (sent) {
    return (
      <p className="mt-3 rounded-lg bg-success/10 p-3 text-sm text-success">
        ¡Solicitud enviada! Tu barbero la confirmará y sumará tu sello.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="space-y-2">
        <Label>¿Qué servicio te realizaste?</Label>
        <Select value={serviceId} onValueChange={setServiceId}>
          <SelectTrigger>
            <SelectValue placeholder="Seleccionar servicio" />
          </SelectTrigger>
          <SelectContent>
            {services.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button className="w-full" onClick={submit} disabled={busy}>
        {busy ? <Spinner /> : null} Solicitar sello
      </Button>
    </div>
  );
}
