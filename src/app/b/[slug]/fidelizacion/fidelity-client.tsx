"use client";

import { useState } from "react";
import { toast } from "sonner";
import { registerPublicCustomerAction, requestCutAction } from "@/lib/actions/public";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function RegisterForm({ slug, dni }: { slug: string; dni: string }) {
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name || !lastName) {
      toast.error("Completá nombre y apellido");
      return;
    }
    setBusy(true);
    try {
      await registerPublicCustomerAction({ slug, name, lastName, dni, whatsapp: whatsapp || undefined });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al registrarte");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3">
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
      <div className="space-y-2">
        <Label>WhatsApp (opcional)</Label>
        <Input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
      </div>
      <Button className="w-full" onClick={submit} disabled={busy}>
        {busy ? <Spinner /> : null} Registrarme
      </Button>
    </div>
  );
}

export function RequestCutForm({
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
    const r = await requestCutAction({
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
        ¡Solicitud enviada! Tu barbero la confirmará en breve.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="space-y-2">
        <Label>Servicio</Label>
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
        {busy ? <Spinner /> : null} Solicitar corte
      </Button>
    </div>
  );
}
