import type { Metadata } from "next";
import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { CreateBarbershopForm } from "./create-form";

export const metadata: Metadata = { title: "Nueva barbería" };

export default function NewBarbershopPage() {
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Nueva barbería"
        description="Registrá un nuevo negocio en la plataforma."
        icon={Building2}
      />
      <div className="max-w-3xl">
        <CreateBarbershopForm />
      </div>
    </div>
  );
}
