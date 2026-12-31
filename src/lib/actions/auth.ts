"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  verifyPassword,
  setSessionCookie,
  destroySession,
  getSession,
} from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().trim().min(3, "Email requerido").max(200),
  password: z.string().min(1, "Contraseña requerida").max(200),
});

export type LoginState = { error?: string; email?: string };

// Rate limiting simple en memoria (por IP)
const attempts = new Map<string, { count: number; resetAt: number }>();
function isRateLimited(key: string): boolean {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || now > rec.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  rec.count += 1;
  return rec.count > 10;
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: "Ingresá un email y una contraseña válidos.", email: raw.email };
  }

  const hdrs = await headers();
  const ip = (hdrs.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (isRateLimited(ip)) {
    return { error: "Demasiados intentos. Esperá unos minutos.", email: raw.email };
  }

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: { tenant: true },
  });

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Credenciales incorrectas.", email: raw.email };
  }
  if (user.status !== "ACTIVE") {
    return { error: "Tu cuenta está desactivada. Contactá al administrador.", email: raw.email };
  }
  if (user.tenant && user.tenant.status === "SUSPENDED") {
    return { error: "La barbería está suspendida.", email: raw.email };
  }

  await setSessionCookie({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tenantId: user.tenantId,
    permissions: user.permissions,
  });

  // Aplicar el tema de la barbería si corresponde
  if (user.tenantId) {
    const settings = await prisma.tenantSettings.findUnique({
      where: { tenantId: user.tenantId },
    });
    const store = await cookies();
    store.set("ads_theme", settings?.theme ?? "dark", {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  await prisma.auditLog.create({
    data: {
      tenantId: user.tenantId,
      userId: user.id,
      action: "auth.login",
      entity: "User",
      entityId: user.id,
      ip,
    },
  });

  if (user.role === Role.SUPERADMIN) redirect("/superadmin");
  redirect("/panel");
}

export async function logoutAction() {
  const session = await getSession();
  await destroySession();
  if (session?.sub) {
    // Al cerrar sesión se cortan las notificaciones push en todos los
    // dispositivos del usuario; al volver a ingresar puede reactivarlas.
    await prisma.pushSubscription
      .deleteMany({ where: { userId: session.sub } })
      .catch(() => undefined);
    await prisma.auditLog
      .create({
        data: {
          tenantId: session.tenantId,
          userId: session.sub,
          action: "auth.logout",
          entity: "User",
          entityId: session.sub,
        },
      })
      .catch(() => {});
  }
  redirect("/login");
}
