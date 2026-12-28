"use server";

import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export async function setThemeAction(theme: "dark" | "light") {
  const store = await cookies();
  store.set("ads_theme", theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  const user = await getCurrentUser();
  if (user?.tenantId) {
    await prisma.tenantSettings.upsert({
      where: { tenantId: user.tenantId },
      update: { theme },
      create: { tenantId: user.tenantId, theme },
    });
  }
}
