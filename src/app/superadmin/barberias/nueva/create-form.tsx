"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { createBarbershopSchema, type CreateBarbershopInput } from "@/lib/validations";
import { createBarbershop } from "@/lib/actions/tenant";
import { slugify } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

export function CreateBarbershopForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CreateBarbershopInput>({
    resolver: zodResolver(createBarbershopSchema),
    defaultValues: {
      name: "",
      slug: "",
      modality: "INDIVIDUAL",
      phone: "",
      whatsapp: "",
      address: "",
      adminName: "",
      adminLastName: "",
      adminEmail: "",
      adminPhone: "",
      adminPassword: "",
    },
  });

  const name = watch("name");
  const modality = watch("modality");

  async function onSubmit(data: CreateBarbershopInput) {
    setPending(true);
    const r = await createBarbershop(data);
    setPending(false);
    if (r.ok) {
      toast.success("Barbería creada correctamente");
      router.push("/superadmin/barberias");
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Datos del negocio</CardTitle>
          <CardDescription>Identidad y modalidad de la barbería.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Nombre comercial</Label>
            <Input
              placeholder="Barbería Ejemplo"
              {...register("name", {
                onChange: (e) => {
                  if (!slugTouched) setValue("slug", slugify(e.target.value));
                },
              })}
            />
            <FieldError message={errors.name?.message} />
          </div>
          <div className="space-y-2">
            <Label>Slug (URL pública)</Label>
            <Input
              placeholder="barberia-ejemplo"
              {...register("slug", {
                onChange: () => setSlugTouched(true),
              })}
            />
            <FieldError message={errors.slug?.message} />
            <p className="text-xs text-muted-foreground">
              adsbarber.com/b/{slugify(name) || "tu-slug"}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Modalidad</Label>
            <div className="flex gap-2">
              {(["INDIVIDUAL", "MULTIPLE"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setValue("modality", m)}
                  className={cn(
                    "flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    modality === m
                      ? "border-brand bg-brand/15 text-brand"
                      : "border-input hover:bg-accent",
                  )}
                >
                  {m === "INDIVIDUAL" ? "Individual" : "Múltiple"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Teléfono</Label>
            <Input placeholder="+54 11 5555 5555" {...register("phone")} />
          </div>
          <div className="space-y-2">
            <Label>WhatsApp</Label>
            <Input placeholder="+54 11 5555 5555" {...register("whatsapp")} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Dirección</Label>
            <Input placeholder="Av. Siempre Viva 123" {...register("address")} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Administrador</CardTitle>
          <CardDescription>
            Cuenta de acceso del dueño o administrador del negocio.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Nombre</Label>
            <Input {...register("adminName")} />
            <FieldError message={errors.adminName?.message} />
          </div>
          <div className="space-y-2">
            <Label>Apellido</Label>
            <Input {...register("adminLastName")} />
            <FieldError message={errors.adminLastName?.message} />
          </div>
          <div className="space-y-2">
            <Label>Email</Label>
            <Input type="email" {...register("adminEmail")} />
            <FieldError message={errors.adminEmail?.message} />
          </div>
          <div className="space-y-2">
            <Label>Teléfono</Label>
            <Input {...register("adminPhone")} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Contraseña</Label>
            <Input type="password" {...register("adminPassword")} />
            <FieldError message={errors.adminPassword?.message} />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : null} Crear barbería
        </Button>
      </div>
    </form>
  );
}
