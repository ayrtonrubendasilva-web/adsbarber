import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@prisma/client";

export const SESSION_COOKIE = "ads_session";

export type SessionPayload = {
  sub: string; // user id
  email: string;
  name: string;
  role: Role;
  tenantId: string | null;
  permissions: string[];
};

const secretKey = () =>
  new TextEncoder().encode(
    process.env.SESSION_SECRET ?? "dev-secret-cambiar-en-produccion",
  );

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey());
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}
