"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import { Plus, MoreHorizontal, Pencil, Ban, Play, Link2 } from "lucide-react";
import { savePlan, togglePlan, assignPlanToTenant } from "@/lib/actions/plan";
import { formatCurrency, toNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/ui/empty-state";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/constants";

const planFormSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido"),
  description: z.string().trim().optional(),
  monthlyFee: z.coerce.number().min(0),
  userLimit: z.coerce.number().int().min(1),
  features: z.string().trim().optional(),
});

type PlanForm = z.infer<typeof planFormSchema>;

type PlanRow = {
  id: string;
  name: string;
  description: string | null;
  monthlyFee: number;
  userLimit: number;
  features: string[];
  active: boolean;
  _count: { subscriptions: number };
};

export function PlansClient({
  plans,
  tenants,
  subscriptions,
}: {
  plans: PlanRow[];
  tenants: { id: string; name: string }[];
  subscriptions: Array<{
    id: string;
    planName: string;
    status: string;
    tenant: { name: string };
    plan: { name: string } | null;
  }>;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PlanRow | null>(null);
  const [assignTarget, setAssignTarget] = useState<PlanRow | null>(null);
  const [tenantId, setTenantId] = useState("");
  const [pending, setPending] = useState(false);

  const { register, handleSubmit, reset, formState } = useForm<PlanForm>({
    resolver: zodResolver(planFormSchema),
  });

  function openCreate() {
    setEditing(null);
    reset({ name: "", description: "", monthlyFee: 0, userLimit: 5, features: "" });
    setDialogOpen(true);
  }
  function openEdit(p: PlanRow) {
    setEditing(p);
    reset({
      name: p.name,
      description: p.description ?? "",
      monthlyFee: toNumber(p.monthlyFee),
      userLimit: p.userLimit,
      features: p.features.join(", "),
    });
    setDialogOpen(true);
  }

  async function onSubmit(data: PlanForm) {
    setPending(true);
    const r = await savePlan({ ...data, id: editing?.id });
    setPending(false);
    if (r.ok) {
      toast.success(editing ? "Plan actualizado" : "Plan creado");
      setDialogOpen(false);
      router.refresh();
    } else toast.error(r.error);
  }

  async function doToggle(p: PlanRow) {
    const r = await togglePlan(p.id);
    if (r.ok) {
      toast.success("Estado actualizado");
      router.refresh();
    } else toast.error(r.error);
  }

  async function doAssign() {
    if (!assignTarget || !tenantId) return;
    setPending(true);
    const r = await assignPlanToTenant(tenantId, assignTarget.id);
    setPending(false);
    if (r.ok) {
      toast.success("Plan asignado");
      setAssignTarget(null);
      router.refresh();
    } else toast.error(r.error);
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-stretch sm:justify-end">
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Nuevo plan
        </Button>
      </div>

      {plans.length === 0 ? (
        <EmptyState title="Sin planes" description="Creá el primer plan comercial." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <Card key={p.id} className={p.active ? "" : "opacity-60"}>
              <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
                <div className="min-w-0">
                  <CardTitle>{p.name}</CardTitle>
                  {p.description && (
                    <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
                  )}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => openEdit(p)}>
                      <Pencil className="h-4 w-4" /> Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setAssignTarget(p)}>
                      <Link2 className="h-4 w-4" /> Asignar a barbería
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => doToggle(p)}>
                      {p.active ? (
                        <>
                          <Ban className="h-4 w-4" /> Desactivar
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" /> Activar
                        </>
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-2xl font-bold">
                  {formatCurrency(p.monthlyFee)}
                  <span className="text-sm font-normal text-muted-foreground">
                    {" "}
                    / mes
                  </span>
                </div>
                <div className="text-sm text-muted-foreground">
                  Hasta {p.userLimit} usuarios · {p._count.subscriptions} suscriptores
                </div>
                {p.features.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-brand" /> {f}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Suscripciones */}
      {subscriptions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Suscripciones</CardTitle>
          </CardHeader>
          <CardContent>
            <Table className="min-w-[520px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Barbería</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subscriptions.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.tenant.name}</TableCell>
                    <TableCell>{s.plan?.name ?? s.planName}</TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {SUBSCRIPTION_STATUS_LABELS[s.status as keyof typeof SUBSCRIPTION_STATUS_LABELS]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Dialog crear/editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar plan" : "Nuevo plan"}</DialogTitle>
            <DialogDescription>Configuración comercial del plan.</DialogDescription>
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Precio mensual</Label>
                <Input type="number" step="0.01" {...register("monthlyFee")} />
              </div>
              <div className="space-y-2">
                <Label>Límite de usuarios</Label>
                <Input type="number" {...register("userLimit")} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Funciones (separadas por coma)</Label>
              <Input placeholder="Agenda, Fidelización, Estadísticas" {...register("features")} />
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

      {/* Asignar a barbería */}
      <Dialog open={!!assignTarget} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Asignar plan</DialogTitle>
            <DialogDescription>
              Asignar "{assignTarget?.name}" a una barbería.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Barbería</Label>
            <Select value={tenantId} onValueChange={setTenantId}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar barbería" />
              </SelectTrigger>
              <SelectContent>
                {tenants.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={doAssign} disabled={!tenantId || pending}>
              {pending ? <Spinner /> : null} Asignar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
