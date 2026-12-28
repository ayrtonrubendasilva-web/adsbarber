"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import {
  confirmServiceRequestAction,
  cancelServiceRequestAction,
} from "@/lib/actions/requests";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { formatDateTime } from "@/lib/utils";

type RequestRow = {
  id: string;
  customerName: string;
  serviceName: string;
  barberName: string | null;
  createdAt: string;
};

export function RequestsSection({ requests }: { requests: RequestRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function confirm(id: string) {
    setBusyId(id);
    const r = await confirmServiceRequestAction({ id });
    setBusyId(null);
    if (r.ok) {
      toast.success(r.data?.rewardCreated ? "Corte confirmado ¡y premio generado!" : "Corte confirmado");
      router.refresh();
    } else toast.error(r.error);
  }

  async function cancel(id: string) {
    setBusyId(id);
    const r = await cancelServiceRequestAction(id);
    setBusyId(null);
    if (r.ok) {
      toast.success("Solicitud cancelada");
      router.refresh();
    } else toast.error(r.error);
  }

  if (requests.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Solicitudes de corte pendientes</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="divide-y">
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-medium">{r.customerName}</div>
                <div className="text-xs text-muted-foreground">
                  {r.serviceName}
                  {r.barberName ? ` · ${r.barberName}` : ""} · {formatDateTime(r.createdAt)}
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => confirm(r.id)} disabled={busyId === r.id}>
                  {busyId === r.id ? <Spinner /> : <Check className="h-4 w-4" />} Confirmar
                </Button>
                <Button size="sm" variant="outline" onClick={() => cancel(r.id)} disabled={busyId === r.id}>
                  <X className="h-4 w-4" /> Cancelar
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
