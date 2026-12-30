"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Power } from "lucide-react";
import { setTenantModules } from "@/lib/actions/tenant";
import { TENANT_MODULES, type TenantModuleKey } from "@/lib/modules";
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
import { cn } from "@/lib/utils";

export function ModulesSwitch({
  id,
  modules,
}: {
  id: string;
  modules: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<TenantModuleKey[]>(
    TENANT_MODULES.map((m) => m.key).filter((k) => modules.includes(k)),
  );
  const [busyKey, setBusyKey] = useState<TenantModuleKey | null>(null);

  function toggle(key: TenantModuleKey) {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function save(next: TenantModuleKey[]) {
    setBusyKey(next.length > 0 ? next[next.length - 1] : "AGENDA");
    const r = await setTenantModules(id, next);
    setBusyKey(null);
    if (r.ok) {
      toast.success("Módulos actualizados");
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Power className="h-4 w-4" /> Módulos habilitados
        </CardTitle>
        <CardDescription>
          Activá o desactivá funcionalidades para esta barbería. Los módulos
          deshabilitados se ocultan del panel y sus rutas quedan bloqueadas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {TENANT_MODULES.map((m) => {
          const active = selected.includes(m.key);
          return (
            <div
              key={m.key}
              className={cn(
                "flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors",
                active ? "border-brand/40 bg-brand/5" : "bg-muted/30",
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {m.label}
                  <Badge variant={active ? "success" : "muted"}>
                    {active ? "Habilitado" : "Deshabilitado"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.description}
                </p>
              </div>
              <Button
                size="sm"
                variant={active ? "outline" : "default"}
                className="shrink-0"
                onClick={() => toggle(m.key)}
                disabled={busyKey !== null}
              >
                {active ? "Desactivar" : "Activar"}
              </Button>
            </div>
          );
        })}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-muted-foreground">
            {selected.length} de {TENANT_MODULES.length} módulos seleccionados
          </p>
          <Button
            onClick={() => save(selected)}
            disabled={busyKey !== null}
          >
            {busyKey !== null ? <Spinner /> : <Check className="h-4 w-4" />}
            Guardar módulos
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
