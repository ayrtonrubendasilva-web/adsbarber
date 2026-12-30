"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Gift, MessageCircle } from "lucide-react";
import { registerManualCutAction, redeemRewardAction } from "@/lib/actions/cuts";
import { Button } from "@/components/ui/button";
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
import { buildWhatsAppUrl } from "@/lib/utils";

export function CustomerActions({
  customerId,
  customerName,
  services,
  barbers,
  rewards,
  whatsapp,
  tenantName,
}: {
  customerId: string;
  customerName: string;
  services: { id: string; name: string; price: number }[];
  barbers: { id: string; name: string }[];
  rewards: { id: string }[];
  whatsapp?: string | null;
  tenantName?: string;
}) {
  const router = useRouter();
  const whatsappUrl = buildWhatsAppUrl(
    whatsapp,
    `Hola ${customerName}, te escribimos de ${tenantName ?? "la barbería"}.`,
  );
  const [cutOpen, setCutOpen] = useState(false);
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // corte manual
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");

  // canje
  const [rewardId, setRewardId] = useState("");

  async function submitCut() {
    if (!serviceId) {
      toast.error("Seleccioná un servicio");
      return;
    }
    setBusy(true);
    const r = await registerManualCutAction({
      customerId,
      serviceId,
      barberId: barberId || undefined,
      price: Number(price) || services.find((s) => s.id === serviceId)?.price || 0,
      notes: notes || undefined,
    });
    setBusy(false);
    if (r.ok) {
      toast.success(r.data?.rewardCreated ? "Corte registrado ¡y premio generado!" : "Corte registrado");
      setCutOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  async function submitRedeem() {
    if (!rewardId) return;
    setBusy(true);
    const r = await redeemRewardAction({ rewardId, serviceId: serviceId || undefined, barberId: barberId || undefined });
    setBusy(false);
    if (r.ok) {
      toast.success("Premio canjeado");
      setRedeemOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  return (
    <div className="grid gap-2 sm:flex sm:flex-wrap">
      <Button onClick={() => setCutOpen(true)} className="w-full sm:w-auto">
        <Plus className="h-4 w-4" /> Registrar corte
      </Button>
      {whatsappUrl && (
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="h-4 w-4" /> Enviar WhatsApp
          </a>
        </Button>
      )}
      {rewards.length > 0 && (
        <Button variant="outline" className="w-full sm:w-auto" onClick={() => setRedeemOpen(true)}>
          <Gift className="h-4 w-4" /> Canjear premio
        </Button>
      )}

      {/* Registrar corte */}
      <Dialog open={cutOpen} onOpenChange={setCutOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar corte</DialogTitle>
            <DialogDescription>Corte manual para {customerName}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Servicio</Label>
              <Select
                value={serviceId}
                onValueChange={(v) => {
                  setServiceId(v);
                  const s = services.find((x) => x.id === v);
                  if (s) setPrice(String(s.price));
                }}
              >
                <SelectTrigger><SelectValue placeholder="Seleccionar servicio" /></SelectTrigger>
                <SelectContent>
                  {services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {barbers.length > 0 && (
              <div className="space-y-2">
                <Label>Barbero</Label>
                <Select value={barberId} onValueChange={setBarberId}>
                  <SelectTrigger><SelectValue placeholder="Seleccionar barbero" /></SelectTrigger>
                  <SelectContent>
                    {barbers.map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Precio</Label>
              <Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Notas</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCutOpen(false)}>Cancelar</Button>
            <Button onClick={submitCut} disabled={busy}>{busy ? <Spinner /> : null} Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Canjear premio */}
      <Dialog open={redeemOpen} onOpenChange={setRedeemOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Canjear premio</DialogTitle>
            <DialogDescription>Registrar un corte gratis por premio.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Premio</Label>
              <Select value={rewardId} onValueChange={setRewardId}>
                <SelectTrigger><SelectValue placeholder="Seleccionar premio" /></SelectTrigger>
                <SelectContent>
                  {rewards.map((r) => (
                    <SelectItem key={r.id} value={r.id}>Corte gratis</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRedeemOpen(false)}>Cancelar</Button>
            <Button onClick={submitRedeem} disabled={busy || !rewardId}>
              {busy ? <Spinner /> : null} Canjear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
