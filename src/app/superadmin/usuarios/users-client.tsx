"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, MoreHorizontal, Pencil, Ban, Play, KeyRound } from "lucide-react";
import { createUserSchema, type CreateUserInput } from "@/lib/validations";
import { createUser, setUserStatus, resetPassword } from "@/lib/actions/users";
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
import { ROLE_LABELS, USER_STATUS_LABELS } from "@/lib/constants";
import type { Role, UserStatus } from "@prisma/client";

type UserRow = {
  id: string;
  name: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: Role;
  status: UserStatus;
  tenant: { id: string; name: string } | null;
};

export function UsersClient({
  users,
  tenants,
}: {
  users: UserRow[];
  tenants: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [pending, setPending] = useState(false);

  const form = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      name: "",
      lastName: "",
      email: "",
      phone: "",
      role: "ADMIN",
      password: "",
      tenantId: tenants[0]?.id ?? "",
    },
  });
  const { register, handleSubmit, setValue, watch, reset, formState } = form;
  const role = watch("role");

  async function onCreate(data: CreateUserInput) {
    setPending(true);
    const r = await createUser(data);
    setPending(false);
    if (r.ok) {
      toast.success("Usuario creado");
      setCreateOpen(false);
      reset();
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  async function toggle(id: string, status: UserStatus) {
    const r = await setUserStatus(id, status);
    if (r.ok) {
      toast.success("Estado actualizado");
      router.refresh();
    } else toast.error(r.error);
  }

  async function doReset(password: string) {
    if (!resetTarget) return;
    const r = await resetPassword({ id: resetTarget.id, password });
    if (r.ok) {
      toast.success("Contraseña restablecida");
      setResetTarget(null);
    } else toast.error(r.error);
  }

  return (
    <div>
      <div className="mb-4 flex justify-stretch sm:justify-end">
        <Button onClick={() => setCreateOpen(true)} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Nuevo usuario
        </Button>
      </div>

      {users.length === 0 ? (
        <EmptyState title="Sin usuarios" description="Creá el primer usuario." />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Barbería</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">
                    {u.name} {u.lastName}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{ROLE_LABELS[u.role]}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {u.tenant?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={u.status === "ACTIVE" ? "success" : "muted"}
                    >
                      {USER_STATUS_LABELS[u.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                        <DropdownMenuItem onClick={() => setResetTarget(u)}>
                          <KeyRound className="h-4 w-4" /> Restablecer contraseña
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() =>
                            toggle(
                              u.id,
                              u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                            )
                          }
                        >
                          {u.status === "ACTIVE" ? (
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
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Crear usuario */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo usuario</DialogTitle>
            <DialogDescription>Crear un administrador o barbero.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onCreate)} className="space-y-4">
            <div className="space-y-2">
              <Label>Rol</Label>
              <Select value={role} onValueChange={(v) => setValue("role", v as "ADMIN" | "BARBER")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Administrador</SelectItem>
                  <SelectItem value="BARBER">Barbero</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Barbería</Label>
              <Select
                value={form.getValues("tenantId")}
                onValueChange={(v) => setValue("tenantId", v)}
              >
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
              <Input type="email" {...register("email")} />
            </div>
            <div className="space-y-2">
              <Label>Teléfono</Label>
              <Input {...register("phone")} />
            </div>
            <div className="space-y-2">
              <Label>Contraseña</Label>
              <Input type="password" {...register("password")} />
              {formState.errors.password && (
                <p className="text-xs text-destructive">
                  {formState.errors.password.message}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : null} Crear
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Restablecer contraseña */}
      <ResetPasswordDialog target={resetTarget} onClose={() => setResetTarget(null)} onReset={doReset} />
    </div>
  );
}

function ResetPasswordDialog({
  target,
  onClose,
  onReset,
}: {
  target: UserRow | null;
  onClose: () => void;
  onReset: (password: string) => void;
}) {
  const [password, setPassword] = useState("");
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Restablecer contraseña</DialogTitle>
          <DialogDescription>
            {target ? `Nueva contraseña para ${target.name} ${target.lastName}.` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>Nueva contraseña</Label>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => onReset(password)} disabled={password.length < 8}>
            Restablecer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
