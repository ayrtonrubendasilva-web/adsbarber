"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Check,
  X,
  Eye,
  CalendarClock,
  Scissors,
  User,
  Phone,
  Ticket,
  History,
  AlertTriangle,
} from "lucide-react";
import type { ServiceRequestStatus, ServiceRequestType } from "@prisma/client";
import {
  confirmServiceRequestAction,
  rejectServiceRequestAction,
} from "@/lib/actions/requests";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StampReceiptCard } from "@/components/stamp-receipt";
import {
  SERVICE_REQUEST_STATUS,
  SERVICE_REQUEST_STATUS_BADGE,
  SERVICE_REQUEST_TYPE_LABELS,
} from "@/lib/constants";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export type RequestRow = {
  id: string;
  customerName: string;
  dni: string;
  /** Nombre original del turno cargado sin DNI, si la solicitud lo reclamó. */
  guestName: string | null;
  serviceName: string;
  price: number;
  barberName: string | null;
  dateTime: string;
  createdAt: string;
  type: ServiceRequestType;
  status: ServiceRequestStatus;
  appointmentId: string | null;
  appointmentCode: string | null;
  attentionTypeLabel: string;
  customerNameForReceipt: string;
  customerLastNameForReceipt: string;
  notes: string | null;
  rejectionReason: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  visitId: string | null;
};

function toReceipt(row: RequestRow, tenantName: string) {
  return {
    tenantName,
    customerName: row.customerNameForReceipt,
    customerLastName: row.customerLastNameForReceipt,
    dni: row.dni,
    guestName: row.guestName,
    serviceName: row.serviceName,
    barberName: row.barberName,
    dateTime: row.dateTime,
    price: row.price,
    discount: 0,
    total: row.price,
    attentionLabel: row.attentionTypeLabel,
    appointmentCode: row.appointmentCode,
    type: row.type,
    notes: row.notes,
  };
}

export function RequestsSection({
  pending,
  resolved,
  tenantName,
}: {
  pending: RequestRow[];
  resolved: RequestRow[];
  tenantName: string;
}) {
  const router = useRouter();
  const [confirmRow, setConfirmRow] = useState<RequestRow | null>(null);
  const [rejectRow, setRejectRow] = useState<RequestRow | null>(null);
  const [receiptRow, setReceiptRow] = useState<RequestRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"confirm" | "reject" | null>(null);

  async function confirm() {
    if (!confirmRow) return;
    setBusy("confirm");
    const r = await confirmServiceRequestAction({ id: confirmRow.id });
    setBusy(null);
    if (r.ok) {
      toast.success(
        r.data?.rewardCreated
          ? "Servicio confirmado: sello acreditado ¡y premio generado!"
          : "Servicio confirmado: sello acreditado",
      );
      setConfirmRow(null);
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  async function reject() {
    if (!rejectRow) return;
    setBusy("reject");
    const r = await rejectServiceRequestAction({
      id: rejectRow.id,
      reason: reason.trim() || undefined,
    });
    setBusy(null);
    if (r.ok) {
      toast.success("Solicitud rechazada. No se acreditó ningún sello.");
      setRejectRow(null);
      setReason("");
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  function rowDetail(r: RequestRow) {
    return (
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div className="flex items-start gap-2">
          <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground">Cliente</div>
            <div className="break-words font-medium">{r.customerName}</div>
            <div className="text-xs text-muted-foreground">DNI {r.dni}</div>
            {r.guestName && (
              <div className="mt-1.5 break-words rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning">
                Turno cargado sin DNI a nombre de: {r.guestName}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Scissors className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <div className="text-xs text-muted-foreground">Servicio</div>
            <div className="font-medium">{r.serviceName}</div>
            <div className="text-xs text-muted-foreground">
              Precio: {formatCurrency(r.price)}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <div className="text-xs text-muted-foreground">Barbero</div>
            <div className="font-medium">{r.barberName ?? "Sin asignar"}</div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <div className="text-xs text-muted-foreground">Fecha y hora</div>
            <div className="font-medium">{formatDateTime(r.dateTime)}</div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <div className="text-xs text-muted-foreground">Tipo de atención</div>
            <div className="font-medium">
              {SERVICE_REQUEST_TYPE_LABELS[r.type]}
            </div>
            <div className="text-xs text-muted-foreground">
              {r.appointmentCode
                ? `Turno vinculado #${r.appointmentCode}`
                : "Sin turno previo"}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <div className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="text-xs text-muted-foreground">Estado</div>
            <Badge variant={SERVICE_REQUEST_STATUS_BADGE[r.status]}>
              {SERVICE_REQUEST_STATUS[r.status]}
            </Badge>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex min-w-0 flex-wrap items-center gap-2 text-base sm:text-lg">
            <span className="min-w-0 break-words">Solicitudes de acreditación de sellos</span>
            {pending.length > 0 && (
              <Badge variant="warning">{pending.length} pendiente{pending.length === 1 ? "" : "s"}</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              No hay solicitudes de sello pendientes. Cuando un cliente escanee
              el QR y confirme su comprobante, aparecerá aquí para que valides
              el servicio y acredites el sello.
            </div>
          ) : (
            <div className="space-y-4">
              {pending.map((r) => (
                <div
                  key={r.id}
                  className="min-w-0 rounded-xl border bg-background p-3.5 shadow-sm sm:p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <Badge
                      variant={r.type === "WALK_IN" ? "brand" : "secondary"}
                      className="h-auto max-w-full whitespace-normal text-left leading-snug"
                    >
                      {r.type === "WALK_IN"
                        ? "Por orden de llegada — Sin turno previo"
                        : "Tenía turno agendado"}
                    </Badge>
                    <Badge variant={SERVICE_REQUEST_STATUS_BADGE[r.status]}>
                      {SERVICE_REQUEST_STATUS[r.status]}
                    </Badge>
                    {r.appointmentCode && (
                      <Badge variant="outline">Turno #{r.appointmentCode}</Badge>
                    )}
                  </div>

                  {rowDetail(r)}

                  <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => setConfirmRow(r)}
                    >
                      <Check className="h-4 w-4" /> Confirmar servicio y acreditar sello
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => setReceiptRow(r)}
                    >
                      <Eye className="h-4 w-4" /> Ver comprobante
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full text-destructive hover:text-destructive sm:w-auto"
                      onClick={() => {
                        setReason("");
                        setRejectRow(r);
                      }}
                    >
                      <X className="h-4 w-4" /> Rechazar solicitud
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {resolved.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4" /> Historial reciente de solicitudes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {resolved.map((r) => (
                <div
                  key={r.id}
                  className="min-w-0 rounded-xl border bg-background p-3.5 shadow-sm sm:p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="break-words font-medium">
                          {r.customerName}
                        </span>
                        <Badge variant={SERVICE_REQUEST_STATUS_BADGE[r.status]}>
                          {SERVICE_REQUEST_STATUS[r.status]}
                        </Badge>
                      </div>
                      <div className="mt-1 break-words text-xs text-muted-foreground">
                        {r.serviceName} · {formatCurrency(r.price)}
                        {r.barberName ? ` · ${r.barberName}` : ""} ·{" "}
                        {formatDateTime(r.dateTime)}
                      </div>
                      <div className="break-words text-xs text-muted-foreground">
                        {SERVICE_REQUEST_TYPE_LABELS[r.type]}
                        {r.resolvedAt
                          ? ` · Resuelta ${formatDateTime(r.resolvedAt)}`
                          : ""}
                        {r.resolvedByName ? ` por ${r.resolvedByName}` : ""}
                      </div>
                      {r.status === "REJECTED" && (
                        <div className="mt-1 flex items-start gap-1.5 text-xs text-destructive">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span className="min-w-0 break-words">
                            {r.rejectionReason
                              ? `Motivo: ${r.rejectionReason}`
                              : "Rechazada sin motivo indicado."}
                          </span>
                        </div>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 w-full shrink-0 sm:h-8 sm:w-auto"
                      onClick={() => setReceiptRow(r)}
                    >
                      <Eye className="h-4 w-4" /> Ver comprobante
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Confirmar y acreditar */}
      <Dialog open={!!confirmRow} onOpenChange={(o) => !o && !busy && setConfirmRow(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar servicio y acreditar sello</DialogTitle>
            <DialogDescription>
              Verificá que los datos del comprobante sean correctos. Al
              confirmar se registra la visita y se acredita exactamente un
              sello en la tarjeta del cliente.
            </DialogDescription>
          </DialogHeader>
          {confirmRow && (
            <StampReceiptCard
              receipt={toReceipt(confirmRow, tenantName)}
              className="shadow-none"
            />
          )}
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setConfirmRow(null)}
              disabled={busy === "confirm"}
            >
              Volver
            </Button>
            <Button onClick={confirm} disabled={busy === "confirm"}>
              {busy === "confirm" ? <Spinner /> : <Check className="h-4 w-4" />}
              Confirmar servicio y acreditar sello
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rechazar */}
      <Dialog
        open={!!rejectRow}
        onOpenChange={(o) => {
          if (!o && !busy) {
            setRejectRow(null);
            setReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rechazar solicitud</DialogTitle>
            <DialogDescription>
              {rejectRow
                ? `Solicitud de ${rejectRow.customerName} — ${rejectRow.serviceName}. No se acreditará ningún sello.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="reject-reason">
              Motivo del rechazo (opcional)
            </label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej.: el servicio no coincide con lo realizado, precio incorrecto, etc."
              maxLength={300}
              rows={3}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setRejectRow(null);
                setReason("");
              }}
              disabled={busy === "reject"}
            >
              Volver
            </Button>
            <Button
              variant="destructive"
              onClick={reject}
              disabled={busy === "reject"}
            >
              {busy === "reject" ? <Spinner /> : <X className="h-4 w-4" />}
              Rechazar solicitud
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ver comprobante */}
      <Dialog open={!!receiptRow} onOpenChange={(o) => !o && setReceiptRow(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Comprobante de servicio</DialogTitle>
            <DialogDescription>
              {receiptRow ? SERVICE_REQUEST_STATUS[receiptRow.status] : ""}
            </DialogDescription>
          </DialogHeader>
          {receiptRow && (
            <>
              <StampReceiptCard
                receipt={toReceipt(receiptRow, tenantName)}
                className="shadow-none"
              />
              {receiptRow.status === "REJECTED" && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {receiptRow.rejectionReason
                    ? `Motivo del rechazo: ${receiptRow.rejectionReason}`
                    : "Solicitud rechazada sin motivo indicado."}
                </p>
              )}
            </>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiptRow(null)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
