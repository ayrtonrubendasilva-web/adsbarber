import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import {
  CalendarDays,
  CreditCard,
  QrCode,
  BarChart3,
  Users,
  ShieldCheck,
  ArrowRight,
  Sparkles,
} from "lucide-react";

const features = [
  {
    icon: CalendarDays,
    title: "Agenda y turnos",
    desc: "Reservas online, calendario profesional y disponibilidad en tiempo real.",
  },
  {
    icon: CreditCard,
    title: "Fidelización",
    desc: "Tarjetas digitales con sellos y premios que hacen volver a tus clientes.",
  },
  {
    icon: QrCode,
    title: "QR exclusivo",
    desc: "Cada barbería con su propio QR para captar clientes al instante.",
  },
  {
    icon: BarChart3,
    title: "Estadísticas",
    desc: "Ingresos, ocupación y clientes recurrentes con reportes exportables.",
  },
  {
    icon: Users,
    title: "Multi-barbero",
    desc: "Modalidad individual o múltiple, con agendas por empleado.",
  },
  {
    icon: ShieldCheck,
    title: "Multi-tenant seguro",
    desc: "Cada negocio funciona de forma aislada, con datos protegidos.",
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-6">
          <Logo size="sm" />
          <Button asChild size="sm">
            <Link href="/login">
              Ingresar <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="brand-texture relative overflow-hidden border-b">
          <div className="mx-auto max-w-6xl px-5 py-14 text-center sm:px-6 sm:py-24">
            <span className="inline-flex animate-fade-in items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
              <Sparkles className="h-3.5 w-3.5" /> Plataforma SaaS para barberías
            </span>
            <h1 className="mx-auto mt-5 max-w-3xl animate-slide-up text-3xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              Gestioná tu barbería como un profesional.
            </h1>
            <p className="mx-auto mt-4 max-w-xl animate-slide-up text-base text-muted-foreground sm:text-lg">
              Turnos, agenda, clientes, fidelización y estadísticas. Todo en una
              sola plataforma multi-tenant.
            </p>
            <div className="mx-auto mt-8 flex max-w-sm animate-slide-up flex-col items-stretch gap-3 sm:max-w-none sm:flex-row sm:items-center sm:justify-center">
              <Button asChild size="xl" className="w-full sm:w-auto">
                <Link href="/login">Ingresar a la plataforma</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16">
          <div className="mx-auto mb-8 max-w-xl text-center sm:mb-10">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Todo lo que tu barbería necesita
            </h2>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Una plataforma completa, rápida y pensada para trabajar desde el
              mostrador o el celular.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {features.map((f) => (
              <div
                key={f.title}
                className="group rounded-2xl border bg-card p-5 transition-all hover:border-brand/30 hover:shadow-md sm:p-6"
              >
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 text-brand sm:mb-4 sm:h-11 sm:w-11">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 text-center text-xs text-muted-foreground sm:flex-row sm:px-6 sm:text-sm">
          <span>ADS BARBER · Plataforma SaaS para barberías</span>
          <Link href="/login" className="hover:text-foreground hover:underline">
            Acceso para barberías
          </Link>
        </div>
      </footer>
    </div>
  );
}
