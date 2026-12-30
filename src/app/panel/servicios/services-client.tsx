"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Pencil, Ban, Play, Trash2 } from "lucide-react";
import { serviceSchema, type ServiceInput } from "@/lib/validations";
import { createService, updateService, toggleService, deleteService } from "@/lib/actions/services";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type ServiceRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  durationMin: number;
  category: string | null;
  active: boolean;
  barberCount: number;
};

export function ServicesClient({ services }: { services: ServiceRow[] }) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<ServiceRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<ServiceInput>({
    resolver: zodResolver(serviceSchema),
  });

  function openCreate() {
    setEditing(null);
    reset({ name: "", description: "", price: 0, durationMin: 30, category: "" });
    setDialogOpen(true);
  }
  function openEdit(s: ServiceRow) {
    setEditing(s);
    reset({
      id: s.id,
      name: s.name,
      description: s.description ?? "",
      price: s.price,
      durationMin: s.durationMin,
      category: s.category ?? "",
    });
    setDialogOpen(true);
  }

  async function onSubmit(data: ServiceInput) {
    setPending(true);
    const r = editing ? await updateService(data) : await createService(data);
    setPending(false);
    if (r.ok) {
      toast.success(editing ? "Servicio actualizado" : "Servicio creado");
      setDialogOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  async function doToggle(s: ServiceRow) {
    const r = await toggleService(s.id);
    if (r.ok) {
      toast.success("Estado actualizado");
      router.refresh();
    } else toast.error(r.error);
  }

  async function doDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    const r = await deleteService(deleting.id);
    setDeleteBusy(false);
    if (r.ok) {
      toast.success("Servicio eliminado");
      setDeleting(null);
      router.refresh();
    } else toast.error(r.error);
  }

  return (
    <div>
      <div className="mb-4 flex justify-stretch sm:justify-end">
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Nuevo servicio
        </Button>
      </div>

      {services.length === 0 ? (
        <EmptyState
          title="Sin servicios"
          description="Creá el primer servicio del catálogo."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Crear servicio
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {services.map((s) => (
            <Card key={s.id} className={s.active ? "min-w-0" : "min-w-0 opacity-70"}>
              <CardContent className="space-y-3 p-4 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="break-words font-semibold">{s.name}</div>
                    {s.category && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {s.category}
                      </div>
                    )}
                  </div>
                  <Badge
                    variant={s.active ? "success" : "muted"}
                    className="shrink-0"
                  >
                    {s.active ? "Activo" : "Inactivo"}
                  </Badge>
                </div>

                {s.description && (
                  <p className="break-words text-sm text-muted-foreground">
                    {s.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold text-brand">
                    {formatCurrency(s.price)}
                  </span>
                  <Badge variant="outline">{s.durationMin} min</Badge>
                  {s.barberCount > 0 && (
                    <Badge variant="outline">
                      {s.barberCount} barbero{s.barberCount === 1 ? "" : "s"}
                    </Badge>
                  )}
                </div>

                <div className="flex justify-end gap-1 border-t pt-2">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="h-10 w-10 sm:h-8 sm:w-8"
                    onClick={() => openEdit(s)}
                    aria-label={`Editar ${s.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="h-10 w-10 sm:h-8 sm:w-8"
                    onClick={() => doToggle(s)}
                    aria-label={s.active ? `Desactivar ${s.name}` : `Activar ${s.name}`}
                  >
                    {s.active ? <Ban className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="h-10 w-10 sm:h-8 sm:w-8"
                    onClick={() => setDeleting(s)}
                    aria-label={`Eliminar ${s.name}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar servicio" : "Nuevo servicio"}</DialogTitle>
            <DialogDescription>Nombre, precio y duración estimada.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label>Nombre</Label>
              <Input {...register("name")} />
              {formState.errors.name && (
                <p className="text-xs text-destructive">{formState.errors.name.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Descripción</Label>
              <Textarea {...register("description")} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>Precio</Label>
                <Input type="number" step="0.01" {...register("price")} />
              </div>
              <div className="space-y-2">
                <Label>Duración (min)</Label>
                <Input type="number" {...register("durationMin")} />
              </div>
              <div className="space-y-2">
                <Label>Categoría</Label>
                <Input placeholder="Corte, Barba…" {...register("category")} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : null} Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Eliminar servicio"
        description={
          deleting
            ? `¿Eliminar el servicio "${deleting.name}"? Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        onConfirm={doDelete}
        busy={deleteBusy}
      />
    </div>
  );
}
