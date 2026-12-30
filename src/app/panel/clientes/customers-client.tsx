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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { buildWhatsAppUrl, formatDate } from "@/lib/utils";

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
        <div className="rounded-xl border bg-card">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>DNI</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead>Fidelización</TableHead>
                <TableHead>Registro</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    {c.name} {c.lastName}
                  </TableCell>
                  <TableCell>{c.dni}</TableCell>
                  <TableCell className="text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <span>{c.whatsapp ?? "—"}</span>
                      {c.whatsapp && buildWhatsAppUrl(c.whatsapp) && (
                        <a
                          href={buildWhatsAppUrl(c.whatsapp)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Enviar mensaje por WhatsApp"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-success transition-colors hover:bg-success/10"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span className="sr-only">Enviar WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Badge variant="brand">
                        <Star className="h-3 w-3" /> {c.stampsCurrent}/{stampsPerReward}
                      </Badge>
                      {c.rewardsAvailable > 0 && (
                        <Badge variant="success">+{c.rewardsAvailable} premio</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(c.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => router.push(`/panel/clientes/${c.id}`)}
                        title="Ver ficha"
                      >
                        <CreditCard className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(c)}
                        title="Editar"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
