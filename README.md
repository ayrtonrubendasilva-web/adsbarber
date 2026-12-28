# ADS BARBER

Plataforma **SaaS multi-tenant** para barberías: gestión de negocios, turnos, agenda, clientes y fidelización con tarjetas digitales de sellos y premios.

- **Stack:** Next.js 16 (App Router) · TypeScript · PostgreSQL · Prisma · Tailwind CSS v4 · shadcn/ui (Radix) · Zod · React Hook Form · Recharts · jose (sesiones)
- **Multi-tenant real:** cada barbería es un tenant aislado a nivel de base de datos y backend. El `tenantId` siempre se deriva de la sesión autenticada, nunca de la URL ni del frontend.

---

## Funcionalidades

| Área | Detalle |
|------|---------|
| **Superadmin** | Dashboard global, gestión de barberías (crear/editar/suspender/eliminar), modalidad individual/múltiple, usuarios, planes comerciales y auditoría. |
| **Panel de barbería** | Dashboard con KPIs y gráficos, agenda (día/semana/mes), clientes, barberos, servicios, fidelización, estadísticas y configuración. |
| **Panel de barbero** | Agenda propia, confirmar/finalizar turnos, registrar cortes y canjear premios (según rol). |
| **Página pública** | Tarjeta de fidelización por QR (`/b/[slug]/fidelizacion`): el cliente se registra o ingresa con su DNI y solicita sellos. |
| **Fidelización** | Sellos por corte confirmado, premio automático al completar la ronda, canje con corte gratis y auditoría. |
| **QR exclusivo** | Cada barbería tiene su propio enlace y QR que identifica al tenant. |
| **Multi-tenant** | DNI único por barbería, tarjetas/agendas independientes, aislamiento estricto. |

---

## Requisitos

- Node.js 18+ (probado con 22)
- PostgreSQL 14+ (probado con 19)

---

## Puesta en marcha (local)

### 1. Base de datos

Crear un rol y una base de datos, por ejemplo:

```sql
CREATE ROLE adsbarber WITH LOGIN PASSWORD 'AdsBarber!2026' CREATEDB;
CREATE DATABASE adsbarber OWNER adsbarber ENCODING 'UTF8';
```

> `CREATEDB` solo es necesario para `prisma migrate dev` (base "shadow").

### 2. Variables de entorno

```bash
cp .env.example .env
```

Editar `.env`:

```env
DATABASE_URL="postgresql://adsbarber:AdsBarber%212026@127.0.0.1:5432/adsbarber?schema=public"
SESSION_SECRET="<secreto-largo-y-aleatorio>"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

Generar un `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 3. Instalar, migrar y sembrar

```bash
npm install
npm run db:migrate   # prisma migrate dev
npm run db:seed      # crea el superadmin
```

### 4. Ejecutar

```bash
npm run dev          # desarrollo
# o
npm run build && npm run start   # producción
```

---

## Credenciales iniciales

- **Superadmin:** `admin@adsbarber.com` / `AdsBarber!2026`

> Cambiá esta contraseña tras el primer ingreso (o setea `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` antes de `db:seed`).

---

## Flujo típico de uso

1. Ingresar como **superadmin** (`/superadmin`).
2. Crear una **barbería** (individual o múltiple) con su administrador.
3. Ingresar al **panel de la barbería** (`/panel`) con las credenciales del administrador.
4. Configurar servicios, barberos (si es múltiple) y horarios.
5. Compartir el enlace público `/b/[slug]` y su QR con los clientes.
6. Los clientes escanean el QR, se registran o ingresan con su DNI y consultan su tarjeta. Los turnos los agenda el barbero desde el panel.

---

## Scripts

| Comando | Descripción |
|---------|-------------|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run start` | Servidor de producción |
| `npm run lint` | ESLint |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:deploy` | `prisma migrate deploy` |
| `npm run db:seed` | Sembrar superadmin |
| `npm run db:studio` | Prisma Studio |
| `npx tsx scripts/smoke.ts` | Prueba de humo end-to-end (crea y elimina datos de prueba) |

---

## Estructura del proyecto

```
src/
  app/                  # rutas (App Router)
    (auth)/login        # login
    superadmin/         # panel global
    panel/              # panel de barbería/barbero
    b/[slug]/           # página pública (fidelización por QR)
    api/                # route handlers (export CSV)
  components/           # UI (shadcn) + layout + charts
  lib/
    actions/            # Server Actions (mutaciones)
    services/           # lógica de negocio (disponibilidad, reservas, cortes…)
    prisma.ts           # cliente singleton
    auth.ts / jwt.ts    # sesiones (JWT en cookie HttpOnly)
    access.ts           # autorización (roles + tenant)
    validations.ts      # esquemas Zod
prisma/
  schema.prisma         # modelo de datos
  migrations/
scripts/
  smoke.ts              # prueba end-to-end
```

---

## Despliegue (Docker / Dokploy)

```bash
docker compose up --build
```

El contenedor ejecuta `prisma migrate deploy` automáticamente antes de arrancar. Para **Dokploy**, apuntar al `Dockerfile` de la raíz y configurar las variables de entorno (`DATABASE_URL`, `SESSION_SECRET`, `NEXT_PUBLIC_APP_URL`).

> El enlace público (`/b/[slug]`) y los QR usan `NEXT_PUBLIC_APP_URL` como base. En producción, setearlo al dominio real.

---

## Seguridad

- Contraseñas con hash (bcrypt).
- Sesiones firmadas (JWT HS256) en cookie `HttpOnly`.
- Middleware (`proxy.ts`) para rutas protegidas.
- Autorización y aislamiento de tenant validados en **backend** (nunca se confía en `tenantId` del cliente).
- Validación con Zod en todas las mutaciones.
- Transacciones con nivel `Serializable` para reservas, cortes y premios (previene doble reserva y doble canje).
- Rate limiting en login.
- Auditoría de acciones sensibles.
- Prevención de SQL injection (ORM), XSS (escapado de React) y CSRF (cookies `SameSite` + Server Actions).
