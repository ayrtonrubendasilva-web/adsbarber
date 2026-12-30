"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Modality } from "@prisma/client";
import { changeModality } from "@/lib/actions/tenant";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { MODALITY_LABELS } from "@/lib/constants";

export function ModalitySwitch({
  id,
  modality,
  barbers,
}: {
  id: string;
  modality: Modality;
  barbers: Array<{
    id: string;
    name: string;
    email: string | null;
    isPrimary: boolean;
    active: boolean;
  }>;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function handleChange() {
    const next: Modality = modality === "INDIVIDUAL" ? "MULTIPLE" : "INDIVIDUAL";
    setPending(true);
    const r = await changeModality(id, next);
    setPending(false);
    if (r.ok) {
      toast.success(`Modalidad cambiada a ${MODALITY_LABELS[next]}`);
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Modalidad de barbería</CardTitle>
        <CardDescription>
          Individual (un barbero) o Múltiple (varios barberos). El cambio no
          elimina datos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Modalidad actual</span>
          <Badge variant="outline">{MODALITY_LABELS[modality]}</Badge>
        </div>

        {barbers.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Barberos ({barbers.length})
            </p>
            <div className="divide-y rounded-lg border">
              {barbers.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="break-words font-medium">{b.name}</div>
                    {b.email && (
                      <div className="break-all text-xs text-muted-foreground">{b.email}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    {b.isPrimary && <Badge variant="brand">Principal</Badge>}
                    <Badge variant={b.active ? "success" : "muted"}>
                      {b.active ? "Activo" : "Inactivo"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <Button
          variant="outline"
          onClick={handleChange}
          disabled={pending}
          className="w-full"
        >
          {pending ? (
            <Spinner />
          ) : (
            `Cambiar a ${modality === "INDIVIDUAL" ? "Múltiple" : "Individual"}`
          )}
        </Button>
        {modality === "MULTIPLE" && (
          <p className="text-xs text-muted-foreground">
            Al pasar a individual, se verifica que no existan turnos futuros
            asignados a otros barberos.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
