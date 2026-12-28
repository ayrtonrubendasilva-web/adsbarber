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
    <main className="min-h-screen">
      {/* Hero */}
      <section className="brand-texture relative overflow-hidden">
        <div className="mx-auto max-w-6xl px-6 py-20 text-center">
          <div className="mx-auto mb-6 w-fit animate-fade-in">
            <Logo size="lg" />
          </div>
          <h1 className="mx-auto max-w-2xl animate-slide-up text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Gestioná tu barbería como un profesional.
          </h1>
          <p className="mx-auto mt-4 max-w-xl animate-slide-up text-lg text-muted-foreground">
            Turnos, agenda, clientes, fidelización y estadísticas. Todo en una
            sola plataforma multi-tenant.
          </p>
          <div className="mt-8 flex animate-slide-up items-center justify-center gap-3">
            <Button asChild size="xl">
              <Link href="/login">Ingresar a la plataforma</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="group rounded-2xl border bg-card p-6 transition-all hover:shadow-md"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand/15 text-brand">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        ADS BARBER · Plataforma SaaS para barberías
      </footer>
    </main>
  );
}
