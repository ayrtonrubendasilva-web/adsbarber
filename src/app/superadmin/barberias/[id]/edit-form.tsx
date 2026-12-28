"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { updateBarbershopSchema, type UpdateBarbershopInput } from "@/lib/validations";
import { updateBarbershop } from "@/lib/actions/tenant";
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

export function EditBarbershopForm(props: {
  id: string;
  name: string;
  slug: string;
  phone: string;
  whatsapp: string;
  address: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UpdateBarbershopInput>({
    resolver: zodResolver(updateBarbershopSchema),
    defaultValues: props,
  });

  async function onSubmit(data: UpdateBarbershopInput) {
    setPending(true);
    const r = await updateBarbershop(data);
    setPending(false);
    if (r.ok) {
      toast.success("Datos actualizados");
      router.refresh();
    } else {
      toast.error(r.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos del negocio</CardTitle>
        <CardDescription>Editar identidad y contacto.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <input type="hidden" {...register("id")} />
          <div className="space-y-2">
            <Label>Nombre comercial</Label>
            <Input {...register("name")} />
            {errors.name && (
              <p className="text-xs text-destructive">{errors.name.message}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Slug</Label>
            <Input {...register("slug")} />
            {errors.slug && (
              <p className="text-xs text-destructive">{errors.slug.message}</p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Teléfono</Label>
              <Input {...register("phone")} />
            </div>
            <div className="space-y-2">
              <Label>WhatsApp</Label>
              <Input {...register("whatsapp")} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Dirección</Label>
            <Input {...register("address")} />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? <Spinner /> : null} Guardar cambios
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
