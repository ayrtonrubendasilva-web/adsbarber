export const TENANT_MODULES = [
  {
    key: "AGENDA",
    label: "Agenda y turnos",
    description:
      "Calendario, turnos, disponibilidad, cortes por orden de llegada y agenda del equipo.",
  },
  {
    key: "CLIENTES",
    label: "Clientes y socios",
    description: "Fichas de clientes, contacto por WhatsApp e historial de cortes.",
  },
  {
    key: "FIDELIZACION",
    label: "Fidelización",
    description:
      "Tarjetas de sellos, premios y solicitudes de acreditación mediante QR.",
  },
  {
    key: "ESTADISTICAS",
    label: "Estadísticas",
    description: "Reportes de ingresos, turnos, servicios y clientes.",
  },
] as const;

export type TenantModuleKey = (typeof TENANT_MODULES)[number]["key"];

export const ALL_TENANT_MODULES: TenantModuleKey[] = TENANT_MODULES.map(
  (m) => m.key,
);

export function isTenantModule(value: unknown): value is TenantModuleKey {
  return (
    typeof value === "string" &&
    (ALL_TENANT_MODULES as string[]).includes(value)
  );
}

/** Devuelve true si el módulo está habilitado para la barbería. */
export function hasModule(
  modules: string[] | null | undefined,
  key: TenantModuleKey,
): boolean {
  return Array.isArray(modules) && modules.includes(key);
}

/** Filtra valores desconocidos y duplicados, conservando el orden del catálogo. */
export function sanitizeTenantModules(input: unknown): TenantModuleKey[] {
  const source = Array.isArray(input) ? input : [];
  const set = new Set(source.filter(isTenantModule));
  return ALL_TENANT_MODULES.filter((key) => set.has(key));
}

export function tenantModuleLabel(key: string): string {
  return TENANT_MODULES.find((m) => m.key === key)?.label ?? key;
}
