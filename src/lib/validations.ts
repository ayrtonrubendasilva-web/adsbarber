import { z } from "zod";

// ── Barberías ────────────────────────────────────────────────

export const createBarbershopSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido").max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones"),
  modality: z.enum(["INDIVIDUAL", "MULTIPLE"]),
  phone: z.string().trim().max(40).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  address: z.string().trim().max(200).optional(),
  adminName: z.string().trim().min(2, "Nombre del admin requerido"),
  adminLastName: z.string().trim().min(2, "Apellido del admin requerido"),
  adminEmail: z.string().trim().email("Email inválido"),
  adminPhone: z.string().trim().max(40).optional(),
  adminPassword: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres"),
});

export type CreateBarbershopInput = z.infer<typeof createBarbershopSchema>;

export const updateBarbershopSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones"),
  phone: z.string().trim().max(40).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  address: z.string().trim().max(200).optional(),
});

export type UpdateBarbershopInput = z.infer<typeof updateBarbershopSchema>;

// ── Usuarios ─────────────────────────────────────────────────

export const createUserSchema = z.object({
  tenantId: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  email: z.string().trim().email("Email inválido"),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(["ADMIN", "BARBER"]),
  password: z.string().min(8, "Mínimo 8 caracteres"),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().email("Email inválido"),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(["SUPERADMIN", "ADMIN", "BARBER"]),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({
  id: z.string().min(1),
  password: z.string().min(8, "Mínimo 8 caracteres"),
});

// ── Clientes ─────────────────────────────────────────────────

export const customerSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  dni: z.string().trim().min(4, "DNI requerido").max(20),
  whatsapp: z.string().trim().max(40).optional(),
});

export type CustomerInput = z.infer<typeof customerSchema>;

// ── Servicios ────────────────────────────────────────────────

export const serviceSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(100),
  description: z.string().trim().max(300).optional(),
  price: z.coerce.number().min(0, "Precio inválido"),
  durationMin: z.coerce.number().int().min(5, "Mínimo 5 minutos").max(480),
  category: z.string().trim().max(60).optional(),
});

export type ServiceInput = z.infer<typeof serviceSchema>;

// ── Barberos ─────────────────────────────────────────────────

export const barberSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  email: z.string().trim().email("Email inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres").optional(),
  dni: z.string().trim().max(20).optional(),
  phone: z.string().trim().max(40).optional(),
  serviceIds: z.array(z.string()).optional(),
});

export type BarberInput = z.infer<typeof barberSchema>;

// ── Turnos ───────────────────────────────────────────────────

export const newCustomerSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  dni: z.string().trim().min(4, "DNI requerido").max(20),
  whatsapp: z.string().trim().max(40).optional(),
});

export type NewCustomerInput = z.infer<typeof newCustomerSchema>;

const durationField = z.coerce
  .number()
  .int("Duración inválida")
  .min(5, "La duración mínima es 5 minutos")
  .max(480, "La duración máxima es 480 minutos");

const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida");

// Turno cargado desde el panel: solo nombre y apellido; DNI opcional.
export const appointmentCreateSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  dni: z.string().trim().max(20).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  serviceId: z.string().min(1, "Seleccioná un servicio"),
  barberId: z.string().min(1, "Seleccioná un barbero"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  time: clockTime,
  durationMin: durationField.optional(),
  notes: z.string().trim().max(500).optional(),
});

export type AppointmentCreateInput = z.infer<typeof appointmentCreateSchema>;

// ── Página pública de fidelización ───────────────────────────

export const publicCustomerSchema = z.object({
  slug: z.string().min(2),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  lastName: z.string().trim().min(2, "Apellido requerido").max(80),
  dni: z.string().trim().min(4, "DNI requerido").max(20),
  whatsapp: z.string().trim().max(40).optional(),
});

export const publicLoginSchema = z.object({
  slug: z.string().min(2),
  dni: z.string().trim().min(4, "DNI requerido").max(20),
});

export const createStampRequestSchema = z
  .object({
    slug: z.string().min(2),
    type: z.enum(["WITH_APPOINTMENT", "WALK_IN"]),
    appointmentId: z.string().min(1).optional(),
    serviceId: z.string().min(1).optional(),
    barberId: z.string().min(1).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.type === "WITH_APPOINTMENT" && !d.appointmentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Seleccioná el turno que querés acreditar.",
        path: ["appointmentId"],
      });
    }
    if (d.type === "WALK_IN") {
      if (!d.serviceId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Seleccioná el servicio que te realizaste.",
          path: ["serviceId"],
        });
      }
      if (!d.barberId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Seleccioná el barbero que te atendió.",
          path: ["barberId"],
        });
      }
    }
  });

export const rejectServiceRequestSchema = z.object({
  id: z.string().min(1),
  reason: z.string().trim().max(300, "El motivo es demasiado largo").optional(),
});

export const walkInCutSchema = z
  .object({
    customerId: z.string().optional(),
    name: z.string().trim().max(80).optional(),
    lastName: z.string().trim().max(80).optional(),
    dni: z.string().trim().max(20).optional(),
    whatsapp: z.string().trim().max(40).optional(),
    serviceId: z.string().min(1, "Seleccioná un servicio"),
    barberId: z.string().optional(),
    price: z.coerce.number().min(0, "Precio inválido").optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.customerId) return;
    if (!d.name || d.name.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Ingresá el nombre del cliente.",
        path: ["name"],
      });
    }
    if (!d.lastName || d.lastName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Ingresá el apellido del cliente.",
        path: ["lastName"],
      });
    }
    if (!d.dni || d.dni.length < 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Ingresá el DNI del cliente para poder acreditar el sello.",
        path: ["dni"],
      });
    }
  });

export type PublicCustomerInput = z.infer<typeof publicCustomerSchema>;
export type PublicLoginInput = z.infer<typeof publicLoginSchema>;
export type CreateStampRequestInput = z.infer<typeof createStampRequestSchema>;
export type WalkInCutInput = z.infer<typeof walkInCutSchema>;

export const appointmentRescheduleSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: clockTime.optional(),
  durationMin: durationField.optional(),
  serviceId: z.string().optional(),
  barberId: z.string().optional(),
  notes: z.string().trim().max(500).optional(),
});

export type AppointmentRescheduleInput = z.infer<typeof appointmentRescheduleSchema>;

export const agendaSlotsSchema = z.object({
  barberId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMin: durationField,
  excludeAppointmentId: z.string().optional(),
  includeTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

export const dayFreeSlotsSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationMin: durationField,
  barberId: z.string().optional(),
});

export const manualSlotCheckSchema = z.object({
  barberId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: clockTime,
  durationMin: durationField,
  excludeAppointmentId: z.string().optional(),
});

// ── Configuración ────────────────────────────────────────────

export const identitySettingsSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido").max(100),
  phone: z.string().trim().max(40).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  address: z.string().trim().max(200).optional(),
});

export const agendaSettingsSchema = z.object({
  slotDurationMin: z.coerce.number().int().min(5).max(240),
  slotGapMin: z.coerce.number().int().min(0).max(120),
  minAdvanceHours: z.coerce.number().int().min(0).max(168),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365),
  autoConfirmPublic: z.boolean(),
});

export const loyaltySettingsSchema = z.object({
  stampsPerReward: z.coerce.number().int().min(1).max(20),
});

export const workingHoursSchema = z.object({
  id: z.string().optional(),
  barberId: z.string().nullable().optional(),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  openMinutes: z.coerce.number().int().min(0).max(1439),
  closeMinutes: z.coerce.number().int().min(0).max(1439),
  breakStartMinutes: z.coerce.number().int().min(0).max(1439).optional(),
  breakEndMinutes: z.coerce.number().int().min(0).max(1439).optional(),
});

export type WorkingHoursInput = z.infer<typeof workingHoursSchema>;

export const scheduleBlockSchema = z.object({
  id: z.string().optional(),
  barberId: z.string().nullable().optional(),
  type: z.enum(["BLOCK", "DAY_OFF", "VACATION"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startMinutes: z.coerce.number().int().min(0).max(1439).optional(),
  endMinutes: z.coerce.number().int().min(0).max(1439).optional(),
  reason: z.string().trim().max(200).optional(),
});

export type ScheduleBlockInput = z.infer<typeof scheduleBlockSchema>;
