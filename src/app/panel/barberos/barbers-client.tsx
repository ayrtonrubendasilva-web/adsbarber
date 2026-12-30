"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Pencil, Ban, Play, Trash2, Star } from "lucide-react";
import { barberSchema, type BarberInput } from "@/lib/validations";
import { createBarber, updateBarber, toggleBarber, deleteBarber } from "@/lib/actions/barbers";
import { cn, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/utils";

type BarberRow = {
  id: string;
  userId: string | null;
  name: string;
  lastName: string;
  email: string;
  phone: string | null;
  dni: string | null;
  active: boolean;
  isPrimary: boolean;
  hireDate: string;
  serviceIds: string[];
};

export function BarbersClient({
  barbers,
  services,
  modality,
}: {
  barbers: BarberRow[];
  services: { id: string; name: string }[];
  modality: string;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BarberRow | null>(null);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<BarberRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<BarberInput>({
    resolver: zodResolver(barberSchema),
  });

  function openCreate() {
    setEditing(null);
    setSelectedServices([]);
    reset({ name: "", lastName: "", email: "", phone: "", dni: "", password: "" });
    setDialogOpen(true);
  }
  function openEdit(b: BarberRow) {
    setEditing(b);
    setSelectedServices(b.serviceIds);
    reset({
      id: b.id,
      name: b.name,
      lastName: b.lastName,
      email: b.email,
      phone: b.phone ?? "",
      dni: b.dni ?? "",
      serviceIds: b.serviceIds,
    });
    setDialogOpen(true);
  }

  async function onSubmit(data: BarberInput) {
    setPending(true);
    const payload = { ...data, serviceIds: selectedServices };
    const r = editing ? await updateBarber(payload) : await createBarber(payload);
    setPending(false);
    if (r.ok) {
      toast.success(editing ? "Barbero actualizado" : "Barbero creado");
      setDialogOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  async function doToggle(b: BarberRow) {
    const r = await toggleBarber(b.id);
    if (r.ok) {
      toast.success("Estado actualizado");
      router.refresh();
    } else toast.error(r.error);
  }

  async function doDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    const r = await deleteBarber(deleting.id);
    setDeleteBusy(false);
    if (r.ok) {
      toast.success("Barbero eliminado");
      setDeleting(null);
      router.refresh();
    } else toast.error(r.error);
  }

  if (modality === "INDIVIDUAL") {
    const primary = barbers[0];
    return (
      <div>
        {primary ? (
          <Card className="max-w-xl">
            <CardContent className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center gap-3 sm:gap-4">
                <Avatar className="h-12 w-12 shrink-0 sm:h-14 sm:w-14">
                  <AvatarFallback>{initials(primary.name, primary.lastName)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="break-words">{primary.name} {primary.lastName}</span>
                    <Badge variant="brand"><Star className="h-3 w-3" /> Principal</Badge>
                  </div>
                  <div className="break-all text-sm text-muted-foreground">{primary.email}</div>
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                DNI: {primary.dni ?? "—"} · Tel: {primary.phone ?? "—"}
              </div>
              <Button onClick={() => openEdit(primary)}>
                <Pencil className="h-4 w-4" /> Editar datos
              </Button>
            </CardContent>
          </Card>
        ) : (
          <EmptyState title="Sin barbero" description="Tu barbería no tiene un barbero asignado." />
        )}

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar datos</DialogTitle>
              <DialogDescription>Datos del barbero principal.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Nombre</Label>
                  <Input {...register("name")} />
                </div>
                <div className="space-y-2">
                  <Label>Apellido</Label>
                  <Input {...register("lastName")} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>DNI (opcional)</Label>
                  <Input {...register("dni")} />
                </div>
                <div className="space-y-2">
                  <Label>Teléfono</Label>
                  <Input {...register("phone")} />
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
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex justify-stretch sm:justify-end">
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Nuevo barbero
        </Button>
      </div>

      {barbers.length === 0 ? (
        <EmptyState
          title="Sin barberos"
          description="Agregá tu primer barbero."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Crear barbero
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {barbers.map((b) => (
            <Card key={b.id}>
              <CardContent className="space-y-3 p-4 sm:p-6">
                <div className="flex items-center gap-3">
                  <Avatar>
                    <AvatarFallback>{initials(b.name, b.lastName)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span className="truncate">{b.name} {b.lastName}</span>
                      {b.isPrimary && (
                        <Star className="h-3.5 w-3.5 fill-brand text-brand" />
                      )}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{b.email}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={b.active ? "success" : "muted"}>
                    {b.active ? "Activo" : "Inactivo"}
                  </Badge>
                  {b.serviceIds.length > 0 && (
                    <Badge variant="outline">{b.serviceIds.length} servicios</Badge>
                  )}
                </div>

                <div className="flex justify-end gap-1 border-t pt-2">
                  <Button variant="ghost" size="icon-sm" onClick={() => openEdit(b)} aria-label={`Editar ${b.name} ${b.lastName}`}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => doToggle(b)} aria-label={b.active ? `Desactivar ${b.name}` : `Activar ${b.name}`}>
                    {b.active ? <Ban className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(b)} aria-label={`Eliminar ${b.name} ${b.lastName}`}>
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
            <DialogTitle>{editing ? "Editar barbero" : "Nuevo barbero"}</DialogTitle>
            <DialogDescription>Datos y servicios que realiza.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Nombre</Label>
                <Input {...register("name")} />
              </div>
              <div className="space-y-2">
                <Label>Apellido</Label>
                <Input {...register("lastName")} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" disabled={!!editing} {...register("email")} />
              {editing && (
                <p className="text-xs text-muted-foreground">El email no se puede cambiar.</p>
              )}
            </div>
            {!editing && (
              <div className="space-y-2">
                <Label>Contraseña</Label>
                <Input type="password" {...register("password")} />
                {formState.errors.password && (
                  <p className="text-xs text-destructive">{formState.errors.password.message}</p>
                )}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>DNI (opcional)</Label>
                <Input {...register("dni")} />
              </div>
              <div className="space-y-2">
                <Label>Teléfono</Label>
                <Input {...register("phone")} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Servicios que realiza</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {services.map((s) => {
                  const checked = selectedServices.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                        checked ? "border-brand bg-brand/10" : "border-input hover:bg-accent",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="accent-[var(--brand)]"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedServices((prev) =>
                            e.target.checked
                              ? [...prev, s.id]
                              : prev.filter((x) => x !== s.id),
                          )
                        }
                      />
                      {s.name}
                    </label>
                  );
                })}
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
        title="Eliminar barbero"
        description={
          deleting
            ? `¿Eliminar a ${deleting.name} ${deleting.lastName}? Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        onConfirm={doDelete}
        busy={deleteBusy}
      />
    </div>
  );
}
