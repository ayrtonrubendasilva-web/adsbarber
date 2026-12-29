import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";

const secretKey = () =>
  new TextEncoder().encode(
    process.env.SESSION_SECRET ?? "dev-secret-cambiar-en-produccion",
  );

/**
 * La cookie de identificación pública se nombra con el id de la barbería:
 * una identificación en una barbería nunca es válida en otra.
 */
export function publicCookieName(tenantId: string): string {
  return `ads_pub_${tenantId}`;
}

export async function setPublicCustomerCookie(
  tenantId: string,
  customerId: string,
): Promise<void> {
  const token = await new SignJWT({
    tenantId,
    customerId,
    kind: "public_customer",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secretKey());

  const store = await cookies();
  store.set(publicCookieName(tenantId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearPublicCustomerCookie(tenantId: string): Promise<void> {
  const store = await cookies();
  store.set(publicCookieName(tenantId), "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
  });
}

export async function getPublicCustomerId(tenantId: string): Promise<string | null> {
  const store = await cookies();
  const token = store.get(publicCookieName(tenantId))?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (
      payload.kind !== "public_customer" ||
      payload.tenantId !== tenantId ||
      typeof payload.customerId !== "string"
    ) {
      return null;
    }
    return payload.customerId;
  } catch {
    return null;
  }
}
