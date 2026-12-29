import { Prisma, type Customer } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

function isUniqueError(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
  );
}

/**
 * Busca un cliente por DNI dentro de la barbería o lo crea si no existe.
 * Garantiza que el cliente tenga su tarjeta de fidelización.
 * El DNI es único por tenant (constraint en DB).
 */
export async function resolveOrCreateCustomerByDni(input: {
  tenantId: string;
  name?: string | null;
  lastName?: string | null;
  dni: string;
  whatsapp?: string | null;
}): Promise<Customer> {
  const dni = input.dni.trim();
  if (dni.length < 4) throw new AppError("DNI inválido.", 400);

  const existing = await prisma.customer.findFirst({
    where: { tenantId: input.tenantId, dni },
  });
  if (existing) {
    if (input.whatsapp && !existing.whatsapp) {
      await prisma.customer.update({
        where: { id: existing.id },
        data: { whatsapp: input.whatsapp },
      });
    }
    await prisma.loyaltyCard.upsert({
      where: { customerId: existing.id },
      update: {},
      create: { tenantId: input.tenantId, customerId: existing.id },
    });
    return existing;
  }

  const name = input.name?.trim() || "Cliente";
  const lastName = input.lastName?.trim() || "Sin apellido";

  try {
    return await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          tenantId: input.tenantId,
          name,
          lastName,
          dni,
          whatsapp: input.whatsapp?.trim() || null,
        },
      });
      await tx.loyaltyCard.upsert({
        where: { customerId: customer.id },
        update: {},
        create: { tenantId: input.tenantId, customerId: customer.id },
      });
      return customer;
    });
  } catch (e) {
    // Otra operación concurrente pudo crear el mismo DNI: reutilizarlo.
    if (isUniqueError(e)) {
      const raced = await prisma.customer.findFirst({
        where: { tenantId: input.tenantId, dni },
      });
      if (raced) return raced;
    }
    throw e;
  }
}
