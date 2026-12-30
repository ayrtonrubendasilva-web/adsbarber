import { CalendarClock, Scissors, User, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { SERVICE_REQUEST_TYPE_LABELS } from "@/lib/constants";

export type StampReceiptView = {
  tenantName: string;
  customerName: string;
  customerLastName: string;
  dni: string;
  /** Nombre con el que se cargó un turno sin DNI (solo si aplica). */
  guestName?: string | null;
  serviceName: string;
  barberName: string | null;
  dateTime: string;
  price: number;
  discount: number;
  total: number;
  attentionLabel: string;
  appointmentCode?: string | null;
  type: "WITH_APPOINTMENT" | "WALK_IN";
  notes?: string | null;
};

/** Comprobante de servicio (estilo ticket) para el cliente y el panel. */
export function StampReceiptCard({
  receipt,
  className,
}: {
  receipt: StampReceiptView;
  className?: string;
}) {
  const walkIn = receipt.type === "WALK_IN";
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm",
        className,
      )}
    >
      <div className="border-b bg-gradient-to-br from-brand/15 via-brand/5 to-transparent px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-brand">
          <Store className="h-4 w-4" /> Comprobante de servicio
        </div>
        <div className="mt-1 text-lg font-bold leading-tight">
          {receipt.tenantName}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
          <Badge variant={walkIn ? "brand" : "default"} className="h-auto max-w-full whitespace-normal text-left leading-snug">
            {walkIn
              ? "Atención por orden de llegada — Sin turno previo"
              : "Tenía turno agendado"}
          </Badge>
          {receipt.appointmentCode && (
            <Badge variant="outline">Turno #{receipt.appointmentCode}</Badge>
          )}
        </div>
      </div>

      <div className="space-y-3 px-4 py-4 text-sm sm:px-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-2">
            <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="font-semibold">
                {receipt.customerName} {receipt.customerLastName}
              </div>
              <div className="text-xs text-muted-foreground">
                DNI {receipt.dni}
              </div>
              {receipt.guestName && (
                <div className="mt-1.5 rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning">
                  Turno cargado sin DNI a nombre de: {receipt.guestName}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-dashed" />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-xs text-muted-foreground">Servicio</div>
            <div className="flex items-center gap-1.5 font-medium">
              <Scissors className="h-4 w-4 text-brand" />
              {receipt.serviceName}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Barbero</div>
            <div className="font-medium">{receipt.barberName ?? "A confirmar"}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Fecha y hora</div>
            <div className="flex items-center gap-1.5 font-medium">
              <CalendarClock className="h-4 w-4 text-muted-foreground" />
              {formatDateTime(receipt.dateTime)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Tipo de atención</div>
            <div className="font-medium">
              {walkIn
                ? "Por orden de llegada — Sin turno previo"
                : SERVICE_REQUEST_TYPE_LABELS.WITH_APPOINTMENT}
            </div>
          </div>
        </div>

        <div className="border-t border-dashed" />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Precio del servicio</span>
            <span>{formatCurrency(receipt.price)}</span>
          </div>
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Descuentos</span>
            <span>
              {receipt.discount > 0
                ? `- ${formatCurrency(receipt.discount)}`
                : "Sin descuentos"}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl bg-brand/10 px-3 py-2 text-base font-bold text-brand">
            <span>Total</span>
            <span>{formatCurrency(receipt.total)}</span>
          </div>
        </div>

        {walkIn && (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            El barbero validará el servicio, el precio y el barbero antes de
            acreditar el sello.
          </p>
        )}
        {receipt.notes &&
          !walkIn &&
          receipt.notes !== receipt.attentionLabel && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Nota: {receipt.notes}
            </p>
          )}
      </div>
    </div>
  );
}
