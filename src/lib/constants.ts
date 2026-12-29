import type {
  AppointmentStatus,
  Modality,
  Role,
  RewardStatus,
  ServiceRequestStatus,
  ServiceRequestType,
  SubscriptionStatus,
  TenantStatus,
  UserStatus,
} from "@prisma/client";

export const APPOINTMENT_STATUS: Record<AppointmentStatus, string> = {
  PENDING: "Pendiente",
  COMPLETED: "Finalizado",
  CANCELLED: "Cancelado",
  NO_SHOW: "Ausente",
};

export const APPOINTMENT_STATUS_BADGE: Record<
  AppointmentStatus,
  "warning" | "success" | "default" | "destructive" | "muted" | "secondary"
> = {
  PENDING: "warning",
  COMPLETED: "success",
  CANCELLED: "destructive",
  NO_SHOW: "secondary",
};

export const SERVICE_REQUEST_STATUS: Record<ServiceRequestStatus, string> = {
  PENDING: "Solicitud de sello pendiente",
  CONFIRMED: "Sello acreditado",
  REJECTED: "Solicitud rechazada",
  CANCELLED: "Solicitud cancelada",
};

export const SERVICE_REQUEST_STATUS_SHORT: Record<ServiceRequestStatus, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Acreditado",
  REJECTED: "Rechazada",
  CANCELLED: "Cancelada",
};

export const SERVICE_REQUEST_STATUS_BADGE: Record<
  ServiceRequestStatus,
  "warning" | "success" | "default" | "destructive" | "muted" | "secondary"
> = {
  PENDING: "warning",
  CONFIRMED: "success",
  REJECTED: "destructive",
  CANCELLED: "muted",
};

export const SERVICE_REQUEST_TYPE_LABELS: Record<ServiceRequestType, string> = {
  WITH_APPOINTMENT: "Tenía turno agendado",
  WALK_IN: "Atención por orden de llegada — Sin turno previo",
};

export const ROLE_LABELS: Record<Role, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Administrador",
  BARBER: "Barbero",
};

export const MODALITY_LABELS: Record<Modality, string> = {
  INDIVIDUAL: "Individual",
  MULTIPLE: "Múltiple",
};

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
  ACTIVE: "Activa",
  SUSPENDED: "Suspendida",
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  TRIAL: "Prueba",
  ACTIVE: "Activa",
  PAST_DUE: "Vencida",
  CANCELED: "Cancelada",
  SUSPENDED: "Suspendida",
};

export const REWARD_STATUS_LABELS: Record<RewardStatus, string> = {
  AVAILABLE: "Disponible",
  REDEEMED: "Canjeado",
  EXPIRED: "Expirado",
};

export const DAY_NAMES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

export const DAY_NAMES_SHORT = [
  "Dom",
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
];

export const APPOINTMENT_STATUSES = Object.keys(
  APPOINTMENT_STATUS,
) as AppointmentStatus[];

export const MODALITIES = Object.keys(MODALITY_LABELS) as Modality[];
export const ROLES = Object.keys(ROLE_LABELS) as Role[];
export const TENANT_STATUSES = Object.keys(
  TENANT_STATUS_LABELS,
) as TenantStatus[];
export const USER_STATUSES = Object.keys(USER_STATUS_LABELS) as UserStatus[];
export const SUBSCRIPTION_STATUSES = Object.keys(
  SUBSCRIPTION_STATUS_LABELS,
) as SubscriptionStatus[];
