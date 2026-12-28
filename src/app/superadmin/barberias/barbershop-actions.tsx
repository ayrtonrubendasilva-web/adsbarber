"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal, Trash2, Ban, Play, ArrowLeftRight } from "lucide-react";
import type { Modality, TenantStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  setBarbershopStatus,
  deleteBarbershop,
  changeModality,
} from "@/lib/actions/tenant";

export function BarbershopActions({
  id,
  slug,
  status,
  modality,
}: {
  id: string;
  slug: string;
  status: TenantStatus;
  modality: Modality;
}) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [busy, setBusy] = useState(false);

  async function toggleStatus() {
    const next: TenantStatus = status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const r = await setBarbershopStatus(id, next);
    if (r.ok) {
      toast.success(next === "ACTIVE" ? "Barbería activada" : "Barbería suspendida");
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  async function switchModality(m: Modality) {
    if (m === modality) return;
    const r = await changeModality(id, m);
    if (r.ok) {
      toast.success(`Modalidad cambiada a ${m === "INDIVIDUAL" ? "Individual" : "Múltiple"}`);
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  async function handleDelete() {
    if (confirmSlug.trim() !== slug) {
      toast.error("El texto no coincide con el slug.");
      return;
    }
    setBusy(true);
    const r = await deleteBarbershop(id);
    setBusy(false);
    if (r.ok) {
      toast.success("Barbería eliminada");
      setDeleteOpen(false);
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Acciones</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link href={`/superadmin/barberias/${id}`}>Ver detalle</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={toggleStatus}>
            {status === "ACTIVE" ? (
              <>
                <Ban className="h-4 w-4" /> Suspender
              </>
            ) : (
              <>
                <Play className="h-4 w-4" /> Reactivar
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              switchModality(modality === "INDIVIDUAL" ? "MULTIPLE" : "INDIVIDUAL")
            }
          >
            <ArrowLeftRight className="h-4 w-4" />
            Pasar a {modality === "INDIVIDUAL" ? "Múltiple" : "Individual"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-4 w-4" /> Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar barbería</DialogTitle>
            <DialogDescription>
              Esta acción es irreversible y eliminará todos los datos del negocio
              (clientes, turnos, cortes, fidelización). Para confirmar, escribí el
              slug{" "}
              <span className="font-mono font-semibold text-foreground">
                {slug}
              </span>
              .
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirm-slug">Slug</Label>
            <Input
              id="confirm-slug"
              value={confirmSlug}
              onChange={(e) => setConfirmSlug(e.target.value)}
              placeholder={slug}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={busy || confirmSlug.trim() !== slug}
            >
              {busy ? <Spinner /> : <Trash2 className="h-4 w-4" />} Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
