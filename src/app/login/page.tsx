import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <main className="brand-texture flex min-h-dvh items-center justify-center px-4 py-8 pb-safe sm:py-10">
      <div className="w-full max-w-sm animate-slide-up">
        <div className="mb-6 flex justify-center">
          <Logo size="lg" />
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xl sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight">
            Bienvenido de nuevo
          </h1>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">
            Ingresá para gestionar tu barbería.
          </p>
          <LoginForm />
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          ADS BARBER · Plataforma de gestión para barberías
        </p>
      </div>
    </main>
  );
}
