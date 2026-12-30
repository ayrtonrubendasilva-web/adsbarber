"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Search, Pencil, CreditCard, Star, MessageCircle } from "lucide-react";
import { customerSchema, type CustomerInput } from "@/lib/validations";
import { createCustomer, updateCustomer } from "@/lib/actions/customers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { buildWhatsAppUrl, formatDate, initials } from "@/lib/utils";

type CustomerRow = {
  id: string;
  name: string;
  lastName: string;
  dni: string;
  whatsapp: string | null;
  createdAt: string;
  stampsCurrent: number;
  rewardsAvailable: number;
  totalStamps: number;
};

export function CustomersClient({
  customers,
  stampsPerReward,
}: {
  customers: CustomerRow[];
  stampsPerReward: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [pending, setPending] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
  });

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.lastName.toLowerCase().includes(q) ||
        c.dni.includes(q),
    );
  }, [customers, query]);

  function openCreate() {
    setEditing(null);
    reset({ name: "", lastName: "", dni: "", whatsapp: "" });
    setDialogOpen(true);
  }
  function openEdit(c: CustomerRow) {
    setEditing(c);
    reset({ id: c.id, name: c.name, lastName: c.lastName, dni: c.dni, whatsapp: c.whatsapp ?? "" });
    setDialogOpen(true);
  }

  async function onSubmit(data: CustomerInput) {
    setPending(true);
    const r = editing ? await updateCustomer(data) : await createCustomer(data);
    setPending(false);
    if (r.ok) {
      toast.success(editing ? "Cliente actualizado" : "Cliente creado");
      setDialogOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-72">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o DNI…"
            className="pl-8"
          />
        </div>
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Nuevo cliente
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Sin clientes"
          description="Registrá tu primer cliente."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Crear cliente
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => {
            const whatsappUrl = c.whatsapp ? buildWhatsAppUrl(c.whatsapp) : null;
            return (
              <Card key={c.id} className="min-w-0">
                <CardContent className="space-y-3 p-4 sm:p-6">
                  <div className="flex items-start gap-3">
                    <Avatar className="h-11 w-11 shrink-0">
                      <AvatarFallback>
                        {initials(c.name, c.lastName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="break-words font-semibold">
                        {c.name} {c.lastName}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        DNI {c.dni}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="brand">
                      <Star className="h-3 w-3" /> {c.stampsCurrent}/{stampsPerReward} sellos
                    </Badge>
                    {c.rewardsAvailable > 0 && (
                      <Badge variant="success">
                        +{c.rewardsAvailable} premio
                        {c.rewardsAvailable === 1 ? "" : "s"}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1 text-sm">
                    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      {c.whatsapp ? (
                        <span className="min-w-0 break-all">{c.whatsapp}</span>
                      ) : (
                        <span>Sin WhatsApp</span>
                      )}
                      {whatsappUrl && (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Enviar mensaje por WhatsApp"
                          aria-label={`Enviar WhatsApp a ${c.name} ${c.lastName}`}
                          className="ml-auto inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-success transition-colors hover:bg-success/10"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Registrado el {formatDate(c.createdAt)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 sm:h-8"
                      onClick={() => router.push(`/panel/clientes/${c.id}`)}
                    >
                      <CreditCard className="h-4 w-4" /> Ver ficha
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="h-10 w-10 sm:h-8 sm:w-8"
                      onClick={() => openEdit(c)}
                      aria-label={`Editar ${c.name} ${c.lastName}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
            <DialogDescription>Datos personales del cliente.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Nombre</Label>
                <Input {...register("name")} />
                {formState.errors.name && (
                  <p className="text-xs text-destructive">{formState.errors.name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Apellido</Label>
                <Input {...register("lastName")} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>DNI</Label>
                <Input {...register("dni")} />
                {formState.errors.dni && (
                  <p className="text-xs text-destructive">{formState.errors.dni.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label>WhatsApp</Label>
                <Input {...register("whatsapp")} />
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
