# Fase 0 · Cimientos — Plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** dejar montado el esqueleto completo del producto sin funcionalidad de negocio:
- monorepo, CI y entornos;
- API hexagonal con un primer módulo `sistema` (estado y versión mínima de la app) y Postgres con migraciones;
- contrato y cliente tipado;
- app Expo con navegación vacía, tokens de diseño e i18n.

La fase termina cuando la app de staging llama a la API de staging, y cuando el CI falla si alguien rompe una frontera entre módulos.

**Arquitectura:** monolito modular hexagonal (diseño, §7):
- `apps/api` es Hono, sin depender de un runtime, y se despliega en Cloudflare Workers. Cada módulo tiene `domain/`, `application/`, `infrastructure/`, `http/` e `index.ts`.
- `packages/contracts` define los esquemas zod y las rutas. De ahí se genera OpenAPI y, de OpenAPI, el cliente tipado que usa `apps/mobile`.
- Las fronteras se comprueban con dependency-cruiser y ESLint.

**Stack:**
- Base: pnpm workspaces, Turborepo y TypeScript estricto.
- API: Hono con `@hono/zod-openapi`, Drizzle ORM con el driver `postgres` (postgres.js) y drizzle-kit.
- Infraestructura: Cloudflare Workers con Wrangler, y Neon como Postgres.
- Cliente: openapi-typescript y openapi-fetch.
- App: Expo con Expo Router, TanStack Query, i18next y Sentry.
- Tests: Vitest; jest-expo y React Native Testing Library para lo que es React Native.
- Calidad y CI: dependency-cruiser y GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (aprobado el 2026-12-19). Léelo antes de empezar: este plan argumenta desde él.

## Restricciones globales

- Coste cero: solo planes gratuitos. Nada de Apple Developer, Google Play Console ni dominio en esta fase.
- Repo `https://github.com/Jerreramarcia/traveltrovel`, rama `main`. Repositorio **público** (decidido por el usuario el 2026-12-19, para poder usar reglas de rama gratis). Solo la cuenta de GitHub `Jerreramarcia`: antes de cualquier `gh` o `git push`, comprueba con `gh auth status` que es la cuenta activa. `HANDOFF.md` y cualquier nota personal no se commitean.
- Autor de los commits: `Jota <jerreramarcia@gmail.com>`, ya en el `git config` local. Mensajes en Conventional Commits, terminados en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Claude nunca hace merge de una PR: la crea y el usuario la mergea.
- Paquetes con ámbito neutro: `@app/config`, `@app/shared`, `@app/contracts`, `@app/ui`, `@app/api`, `@app/mobile` y `@app/boundaries` (en `tooling/`). El nombre visible de la app sale solo de `APP_NAME` en `apps/mobile/src/config.ts`, con valor `"TravelTrovel"` (provisional).
- Idioma del código **[decisión del plan]**:
  - identificadores (tipos, funciones, variables, tablas y columnas) en inglés;
  - nombres de módulo y esquemas de Postgres en español, como aprobó el diseño (`sistema`, `viajes`…);
  - textos de UI en español vía i18n; documentación en español.
- TypeScript con `strict: true` y `noUncheckedIndexedAccess: true`. `any` solo con un comentario que lo justifique.
- Versiones: la última estable de cada herramienta el día de la ejecución, fijada exacta en `package.json`. Expo: el SDK que instale `create-expo-app`. Node: `24` (en `.nvmrc` y en `engines`).
- Finales de línea LF en el repo (`.gitattributes` con `* text=auto eol=lf`).
- Estilo visual (spec §5):
  - colores: fondo `#F3F5F4`, texto `#10231F`, acento `#0B6E5F`, acento claro `#DCEFEA`, bordes `#DDE4E1`, texto secundario `#52625E`;
  - tipografías: Inter para el texto y Space Grotesk para los títulos;
  - botones de 44–48 px y radios de 14–18 px.
- Pestañas de la app, en este orden (bocetos): Descubrir, Guardados, Mis viajes, Perfil.
- iPhone se prueba con Expo Go: ningún módulo nativo que Expo Go no incluya. Android con development build APK de EAS (plan gratuito).

## Foco de revisión

Situaciones que el spec implica y que ninguna prueba "feliz" cubre. Cada una tiene su test en la tarea indicada:

1. **La base de datos no responde** (Neon dormido o caído). `GET /v1/sistema/estado` responde 503 con `status: "degraded"` y `minAppVersion: null`, reporta el error y no se cae. La app muestra "Sin conexión con el servidor" y no bloquea al usuario. → Tareas 6 y 11.
2. **Versión mínima mal escrita en la base de datos** (`"1.0"`, `"abc"`). `isVersionBelow` devuelve `false`, nunca bloquea a nadie por un dato malo, y no lanza excepción. → Tarea 3.
3. **Falta una variable de entorno o es inválida.** `loadConfig` lanza un error que nombra cada variable mala, y la API no sirve peticiones con una configuración a medias. → Tarea 6.
4. **Ruta inexistente o excepción inesperada.** La respuesta es siempre JSON `{ error: { code, message } }`: 404 `NOT_FOUND` o 500 `INTERNAL_ERROR`. Nunca HTML ni la traza del error. El 500 se reporta. → Tarea 6.
5. **La red del móvil falla o tarda.** El cliente corta a los 10 s y la app muestra el estado de error con opción de reintentar, sin pantalla en blanco. → Tareas 9 y 11.

---

## Estructura de archivos

```
.
├─ .github/workflows/ci.yml · deploy.yml
├─ .gitattributes · .gitignore · .editorconfig · .nvmrc · .npmrc
├─ package.json · pnpm-workspace.yaml · turbo.json · docker-compose.yml · README.md
├─ docs/adr/0001-infraestructura-gratuita.md · 0002-convenciones-de-codigo.md
├─ docs/fases/fase-0-checklist.md
├─ tooling/boundaries/        .dependency-cruiser.cjs, fixtures/ y su test
├─ packages/config/           tsconfig.base.json, eslint.config.js, prettier.config.js
├─ packages/shared/src/       result.ts, domain-error.ts, version.ts (+ *.test.ts), index.ts
├─ packages/contracts/src/    errors.ts, sistema.ts, index.ts, client.ts, generated/openapi.d.ts, openapi.json
├─ packages/ui/src/           tokens.ts, Button.tsx, Card.tsx, Text.tsx (+ tests), index.ts
├─ apps/api/
│  ├─ drizzle.config.ts · wrangler.jsonc · drizzle/ (migraciones)
│  └─ src/
│     ├─ main.ts              raíz de composición y entrada de Workers
│     ├─ app.ts               createApp(deps)
│     ├─ platform/            config.ts, db.ts, errors.ts, observability.ts (sin lógica de negocio)
│     ├─ scripts/generate-openapi.ts
│     └─ modules/sistema/
│        ├─ domain/system-status.ts
│        ├─ application/settings-repository.ts, settings-repository.contract.ts, get-system-status.ts
│        ├─ infrastructure/schema.ts, in-memory-settings-repository.ts, drizzle-settings-repository.ts
│        ├─ http/routes.ts
│        └─ index.ts
└─ apps/mobile/
   ├─ app/_layout.tsx · app/(tabs)/_layout.tsx · descubrir.tsx · guardados.tsx · mis-viajes.tsx · perfil.tsx
   ├─ eas.json · app.config.ts
   └─ src/config.ts · lib/api.ts · lib/i18n.ts · lib/sentry.ts · locales/es.json
      └─ features/sistema/  useSystemStatus.ts, UpdateGate.tsx, ApiStatusBanner.tsx, index.ts (+ tests)
```

Fuera de alcance en esta fase, porque llega cuando un módulo lo necesite:
- `Money` y los ids UUID v7, en las fases 1 y 4;
- la tabla de salida de eventos (outbox), en la fase 1 con `CuentaEliminada`;
- el auth y cualquier tabla de negocio.

---

### Tarea 1: Proveedores gratuitos verificados y cuentas creadas

**Archivos:**
- Crear: `docs/adr/0001-infraestructura-gratuita.md`

**Interfaces:**
- Produce: los nombres de secretos y variables que usan las tareas 8, 12 y 13:
  - en GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL_STAGING`, `DATABASE_URL_PRODUCTION`;
  - en el Worker: `DATABASE_URL`, `SENTRY_DSN`;
  - en la app: `EXPO_PUBLIC_SENTRY_DSN`.

- [ ] **Paso 1: Verificar en la documentación oficial vigente estos límites y anotarlos en el ADR con la fuente y la fecha:**
  - Cloudflare Workers Free: peticiones al día, CPU por petición, `connect()` TCP disponible y entornos.
  - Neon Free: almacenamiento, ramas, si suspende por inactividad y cuánto tarda en despertar.
  - EAS Free: builds al mes de Android.
  - Sentry Developer: eventos al mes.
  - GitHub Free en un repo público: minutos de Actions y rulesets disponibles.

  **Puerta:** si algo contradice el spec (por ejemplo, que Workers Free no permita TCP hacia Postgres, o que Neon deje de ser gratis), para y avisa al usuario antes de seguir.
- [ ] **Paso 2: Escribir el ADR 0001.** Contexto: coste cero, spec §5. Decisión: Workers + Neon. Consecuencias:
  - CPU por petición, ya señalada para la fase 1;
  - arranque en frío de Neon;
  - el repo es público para que GitHub Free permita reglas de rama: en la tarea 12 se crea una que bloquea el merge a `main` si `ci` no está en verde.
- [ ] **Paso 3: Tarea del usuario.** Pídele, en un solo mensaje, que cree las cuentas gratuitas de Cloudflare, Neon, Expo y Sentry. En Neon: un proyecto con las ramas `production` y `staging`. En Sentry: los proyectos `api` y `mobile`. No pidas que te pegue secretos en el chat: los cargará él en la tarea 13.
- [ ] **Paso 4: Commit** `docs(adr): infraestructura gratuita de la fase 0`.

---

### Tarea 2: Monorepo base y calidad compartida

**Archivos:**
- Crear: `package.json`, `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tooling/*`), `turbo.json`, `.gitattributes`, `.gitignore`, `.editorconfig`, `.nvmrc` (`24`), `.npmrc`, `README.md`
- Crear: `packages/config/{package.json,tsconfig.base.json,eslint.config.js,prettier.config.js}`
- Crear: `docs/adr/0002-convenciones-de-codigo.md`, que recoge las restricciones globales de idioma, nombres y commits de este plan.

**Interfaces:**
- Produce estos scripts en la raíz, que las demás tareas y el CI usan con estos nombres:
  - `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, cada uno con `turbo run <x>`;
  - `pnpm test:int`, solo los tests `*.int.test.ts`, que necesitan `DATABASE_URL`;
  - `pnpm boundaries`, que llega en la tarea 4;
  - `pnpm format:check`.
- Produce `@app/config/tsconfig.base.json` (todos los `tsconfig` lo extienden) y `@app/config/eslint` (todas las configs de ESLint lo importan).

- [ ] **Paso 1:** crea los archivos. En `.gitignore`: `node_modules`, `.turbo`, `dist`, `.expo`, `.wrangler`, `.env*` (excepto `.env.example`), `.dev.vars`, `*.tsbuildinfo`, `HANDOFF.md`. En ESLint: typescript-eslint en modo `strict-type-checked` y la regla `@typescript-eslint/no-explicit-any: error`.
- [ ] **Paso 2: Verificar.** Ejecuta `pnpm install && pnpm lint && pnpm typecheck && pnpm format:check`. Resultado esperado: termina con código 0, aunque todavía no haya paquetes.
- [ ] **Paso 3: Commit y push.** Commit `chore: monorepo base con pnpm, turbo y config compartida`. Después `git push -u origin main`, que sube también el commit del diseño. A partir de aquí se trabaja en la rama `feat/fase-0-cimientos`.

---

### Tarea 3: Núcleo compartido (`@app/shared`)

**Archivos:**
- Crear: `packages/shared/src/{result.ts,domain-error.ts,version.ts,index.ts}` y `packages/shared/src/version.test.ts`, `result.test.ts`

**Interfaces:**
- Produce:
  - `type Result<T, E> = { ok: true; value: T } | { ok: false; error: E }`, con `ok<T>(value: T)` y `err<E>(error: E)`.
  - `class DomainError extends Error { constructor(readonly code: string, message: string) }`.
  - `parseVersion(v: string): { major: number; minor: number; patch: number } | null`.
  - `isVersionBelow(current: string, minimum: string): boolean`.

- [ ] **Paso 1: Tests que fallan** (`version.test.ts`):

```ts
it.each([
  ['0.9.9', '1.0.0', true],
  ['1.0.0', '1.0.0', false],
  ['1.2.0', '1.10.0', true],   // numérico, no alfabético
  ['1.10.0', '1.9.0', false],
  ['2.0.0', '1.99.99', false],
])('isVersionBelow(%s, %s) = %s', (a, b, expected) => expect(isVersionBelow(a, b)).toBe(expected))

it.each(['1.0', 'abc', '', '1.0.0-beta', ' 1.0.0'])('versión inválida %j nunca bloquea', (bad) => {
  expect(isVersionBelow(bad, '1.0.0')).toBe(false)
  expect(isVersionBelow('1.0.0', bad)).toBe(false)
  expect(parseVersion(bad)).toBeNull()
})
```

`result.test.ts`: `ok(1)` da `{ ok: true, value: 1 }` y `err('x')` da `{ ok: false, error: 'x' }`.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/shared test`. Esperado: FALLA porque los módulos no existen.
- [ ] **Paso 3:** implementa. `parseVersion` acepta solo `^\d+\.\d+\.\d+$`. `@app/shared` no tiene dependencias de runtime.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/shared test`. Esperado: PASA.
- [ ] **Paso 5: Commit** `feat(shared): Result, DomainError e isVersionBelow`.

---

### Tarea 4: Fronteras comprobadas (`tooling/boundaries`)

**Archivos:**
- Crear: `tooling/boundaries/.dependency-cruiser.cjs`, `tooling/boundaries/boundaries.test.ts`, `tooling/boundaries/fixtures/**`
- Modificar: `package.json` de la raíz (script `boundaries`) y `packages/config/eslint.config.js` (regla de `fetch`)

**Interfaces:**
- Produce `pnpm boundaries`, que ejecuta depcruise sobre `apps` y `packages` y falla si hay alguna violación.

Reglas. El nombre de cada regla es el que comprueba el test, y cada una sale del spec §7.6:

| Regla | Prohíbe |
|---|---|
| `domain-is-pure` | que `apps/api/src/modules/*/domain/` importe algo que no sea su propio `domain/` o `@app/shared` |
| `application-no-outer-layers` | que `*/application/` importe `infrastructure/` o `http/` |
| `http-no-infrastructure` | que `*/http/` importe `infrastructure/` |
| `sdk-only-in-adapters` | importar `drizzle-orm`, `postgres` o `@sentry/*` fuera de `*/infrastructure/` y `apps/api/src/platform/` |
| `module-public-api` | que el módulo A importe cualquier archivo del módulo B que no sea `modules/B/index.ts` |
| `platform-no-modules` | que `apps/api/src/platform/` importe `modules/` |
| `mobile-feature-public-api` | que `features/A` importe archivos de `features/B` que no sean su `index.ts` |
| `mobile-no-api` | que `apps/mobile` importe `apps/api` |
| `no-circular` | ciclos de importación |

La regla 7 del spec, "nadie llama a `fetch` fuera del cliente tipado", la aplica ESLint, no depcruise: `no-restricted-globals` con `fetch` en `apps/mobile/**`, salvo `apps/mobile/src/lib/api.ts`.

- [ ] **Paso 1: Test que falla.** En `fixtures/` monta un árbol mínimo que imita las rutas reales (`apps/api/src/modules/a/domain/x.ts` importando `drizzle-orm`, etc.), con **una violación por regla** y un archivo limpio. `boundaries.test.ts` usa la API `cruise()` de dependency-cruiser con la config real sobre `fixtures/` y comprueba:

```ts
expect(ruleNames(result)).toEqual(expect.arrayContaining([
  'domain-is-pure', 'application-no-outer-layers', 'http-no-infrastructure', 'sdk-only-in-adapters',
  'module-public-api', 'platform-no-modules', 'mobile-feature-public-api', 'mobile-no-api', 'no-circular',
]))
expect(violationsFrom(result, 'fixtures/apps/api/src/modules/a/domain/clean.ts')).toEqual([])
```

- [ ] **Paso 2:** ejecuta `pnpm --filter @app/boundaries test`. Esperado: FALLA porque la config no existe.
- [ ] **Paso 3:** escribe `.dependency-cruiser.cjs` con las reglas, todas con `severity: 'error'`, y excluye `fixtures/` cuando se ejecuta sobre el repo real.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/boundaries test && pnpm boundaries`. Esperado: el test PASA y `pnpm boundaries` da 0 violaciones en el repo real.
- [ ] **Paso 5: Commit** `chore(boundaries): reglas de dependencia entre capas y módulos`.

---

### Tarea 5: Contrato de `sistema` (`@app/contracts`)

**Archivos:**
- Crear: `packages/contracts/src/{errors.ts,sistema.ts,index.ts}` y `packages/contracts/src/sistema.test.ts`

**Interfaces:**
- Produce:
  - `ErrorCode = 'NOT_FOUND' | 'INTERNAL_ERROR' | 'INVALID_REQUEST'`;
  - `ErrorResponseSchema = z.object({ error: z.object({ code: z.enum([...]), message: z.string() }) })`;
  - `SystemStatusSchema = z.object({ status: z.enum(['ok','degraded']), minAppVersion: z.string().nullable(), environment: z.enum(['local','staging','production']) })` y `type SystemStatus = z.infer<…>`;
  - `systemStatusRoute = createRoute({ method: 'get', path: '/v1/sistema/estado', responses: { 200: SystemStatusSchema, 503: SystemStatusSchema } })`, de `@hono/zod-openapi`.
- Entradas del paquete (`exports`): `"."` para los esquemas y rutas que usa la API, y `"./client"` para lo que usa la app (tarea 9). `"./client"` no debe arrastrar `@hono/zod-openapi` a la app.

- [ ] **Paso 1: Tests que fallan.**
  - `SystemStatusSchema.parse` acepta `{ status: 'degraded', minAppVersion: null, environment: 'staging' }`.
  - Rechaza `status: 'down'`.
  - `ErrorResponseSchema` rechaza un `code` que no esté en la lista.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/contracts test`. Esperado: FALLA.
- [ ] **Paso 3:** implementa.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/contracts test`. Esperado: PASA.
- [ ] **Paso 5: Commit** `feat(contracts): esquemas de error y estado del sistema`.

---

### Tarea 6: Esqueleto de la API y módulo `sistema` con adaptador en memoria

**Archivos:**
- Crear: `apps/api/src/platform/{config.ts,errors.ts,observability.ts}`, `apps/api/src/app.ts`
- Crear: `apps/api/src/modules/sistema/domain/system-status.ts`, `application/{settings-repository.ts,settings-repository.contract.ts,get-system-status.ts}`, `infrastructure/in-memory-settings-repository.ts`, `http/routes.ts`, `index.ts`
- Tests: `apps/api/src/platform/config.test.ts`, `apps/api/src/modules/sistema/application/get-system-status.test.ts`, `apps/api/src/modules/sistema/infrastructure/in-memory-settings-repository.test.ts`, `apps/api/src/app.test.ts`

**Interfaces:**
- Consume: `SystemStatusSchema`, `systemStatusRoute`, `ErrorResponseSchema` (tarea 5) y `DomainError` (tarea 3).
- Produce:
  - `type Environment = 'local' | 'staging' | 'production'`.
  - `type Config = { environment: Environment; databaseUrl: string; sentryDsn: string | undefined }`.
  - `loadConfig(env: Record<string, unknown>): Config`, que lanza `Error` con todas las claves inválidas en el mensaje. `DATABASE_URL` debe ser una URL `postgres://` o `postgresql://`, `ENVIRONMENT` uno de los tres valores y `SENTRY_DSN` es opcional.
  - En `platform/observability.ts`: `interface ErrorReporter { capture(error: unknown, context?: Record<string, unknown>): void }` y `interface Logger { info(msg: string, fields?: Record<string, unknown>): void; error(msg: string, fields?: Record<string, unknown>): void }`. También `createConsoleLogger(): Logger`, que escribe una línea JSON (en lugar de pino, que no funciona bien en Workers; anótalo en el ADR 0002) con `level`, `msg`, `time` y los campos, y `noopErrorReporter`.
  - `interface SettingsRepository { getMinAppVersion(): Promise<string | null> }`.
  - `settingsRepositoryContract(name: string, makeSubject: () => Promise<{ repo: SettingsRepository; setMinAppVersion(v: string | null): Promise<void>; cleanup(): Promise<void> }>): void`. Es la batería de tests que debe pasar todo adaptador.
  - `getSystemStatus(deps: { settings: SettingsRepository; environment: Environment; errorReporter: ErrorReporter }): Promise<SystemStatus>`.
  - `class InMemorySettingsRepository implements SettingsRepository`, con `constructor(minAppVersion: string | null = null)` y un `failWith(error: Error)` para simular la caída.
  - `type AppDeps = { config: Config; settings: SettingsRepository; errorReporter: ErrorReporter; logger: Logger }`.
  - `createApp(deps: AppDeps): OpenAPIHono`.

- [ ] **Paso 1: Tests que fallan.**
  - `config.test.ts`: con `{}` lanza un error cuyo mensaje contiene `DATABASE_URL` y `ENVIRONMENT`. Con `DATABASE_URL: 'mysql://x'` lanza y nombra `DATABASE_URL`. Con valores válidos devuelve el `Config`.
  - `settings-repository.contract.ts`: casos "devuelve null si no hay valor" y "devuelve el valor guardado `'1.2.3'`". `in-memory-settings-repository.test.ts` llama a `settingsRepositoryContract('memoria', …)`.
  - `get-system-status.test.ts`:
    - si el repositorio devuelve `'0.1.0'`, el resultado es `{ status: 'ok', minAppVersion: '0.1.0', environment: 'local' }`;
    - si `failWith(new Error('db down'))`, el resultado es `{ status: 'degraded', minAppVersion: null, … }` y el `errorReporter` falso recibió ese error.
  - `app.test.ts`, con `app.request()`:
    - `GET /v1/sistema/estado` da 200 y un body que valida contra `SystemStatusSchema`;
    - con el repositorio caído da **503** con `status: 'degraded'`;
    - `GET /v1/no-existe` da 404 con `{ error: { code: 'NOT_FOUND' } }` y `content-type` JSON;
    - una ruta de prueba que lanza `new Error('boom')` da 500 con `code: 'INTERNAL_ERROR'`, el body no contiene `boom` ni `at `, y el `errorReporter` lo capturó.

    La ruta de prueba se registra solo en el test, con `app.get('/__test/boom', …)` sobre la app ya creada.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/api test`. Esperado: FALLA.
- [ ] **Paso 3: Implementación.**
  - `createApp` monta `sistema` con `app.openapi(systemStatusRoute, …)` a través de `modules/sistema/index.ts`, que exporta `registerSistemaRoutes(app, deps)`.
  - `platform/errors.ts` define `notFound` y `onError`, que traducen a `ErrorResponseSchema`. Un `DomainError` responde 400 con su `code`; cualquier otro error, 500.
  - `getSystemStatus` captura la excepción del repositorio; no la propaga.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/api test && pnpm boundaries`. Esperado: PASA, con 0 violaciones.
- [ ] **Paso 5: Commit** `feat(api): esqueleto hexagonal y módulo sistema`.

---

### Tarea 7: Postgres, migraciones y adaptador Drizzle

**Archivos:**
- Crear: `docker-compose.yml` (servicio `postgres`, imagen `postgres:17`, puerto `5432`, base `app`, usuario y contraseña `app`), `apps/api/drizzle.config.ts`, `apps/api/src/platform/db.ts`, `apps/api/src/modules/sistema/infrastructure/{schema.ts,drizzle-settings-repository.ts}`, `apps/api/drizzle/0000_*.sql`, `apps/api/.env.example`
- Test: `apps/api/src/modules/sistema/infrastructure/drizzle-settings-repository.int.test.ts`

**Interfaces:**
- Consume: `SettingsRepository` y `settingsRepositoryContract` (tarea 6).
- Produce:
  - `createDb(databaseUrl: string): { db: PostgresJsDatabase; close(): Promise<void> }`, con `postgres(url, { max: 1, prepare: false })`. En Workers se crea un cliente por petición y no se reutiliza entre peticiones.
  - `settings = pgSchema('sistema').table('settings', { key: text('key').primaryKey(), value: text('value').notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow() })`.
  - `class DrizzleSettingsRepository implements SettingsRepository { constructor(db: PostgresJsDatabase) }`. Lee la clave `'min_app_version'`.
  - Scripts de `@app/api`: `db:generate` (drizzle-kit generate) y `db:migrate` (drizzle-kit migrate, usando `DATABASE_URL`).

- [ ] **Paso 1: Test que falla.** `drizzle-settings-repository.int.test.ts` llama a `settingsRepositoryContract('postgres', …)`. `setMinAppVersion` hace upsert o delete en `sistema.settings`, y `cleanup` cierra el cliente.
- [ ] **Paso 2:** ejecuta `docker compose up -d postgres && DATABASE_URL=postgres://app:app@localhost:5432/app pnpm --filter @app/api test:int`. Esperado: FALLA.
- [ ] **Paso 3:** implementa el esquema y el adaptador. Ejecuta `db:generate` y añade al final del SQL generado el valor inicial: `INSERT INTO sistema.settings (key, value) VALUES ('min_app_version', '0.1.0');`. Ejecuta `db:migrate`.
- [ ] **Paso 4:** repite el comando del paso 2. Esperado: PASA, la misma batería que la del adaptador en memoria.
- [ ] **Paso 5: Commit** `feat(api): Postgres con migraciones y adaptador Drizzle de settings`.

---

### Tarea 8: Entrada de Workers, entornos y Sentry en la API

**Archivos:**
- Crear: `apps/api/src/main.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/platform/sentry-error-reporter.ts`
- Test: `apps/api/src/main.test.ts`

**Interfaces:**
- Consume: `createApp`, `loadConfig`, `createDb`, `DrizzleSettingsRepository` y `createConsoleLogger`.
- Produce:
  - `export default { fetch(request: Request, env: Record<string, unknown>, ctx: ExecutionContext): Promise<Response> }` en `main.ts`;
  - `createSentryErrorReporter(dsn: string, environment: Environment): ErrorReporter`, con `@sentry/cloudflare`.

- [ ] **Paso 1: Test que falla.** En `main.test.ts`, llamar a `main.fetch(new Request('http://x/v1/sistema/estado'), { ENVIRONMENT: 'staging' }, ctx)`, sin `DATABASE_URL`, devuelve 500 con `{ error: { code: 'INTERNAL_ERROR' } }`. El logger falso recibió un error que nombra `DATABASE_URL`, y la respuesta no lo menciona.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/api test`. Esperado: FALLA.
- [ ] **Paso 3: Implementación.**
  - `main.ts` es la raíz de composición. En cada petición carga la config, crea la base de datos, construye las dependencias, delega en `createApp(deps).fetch` y cierra la base de datos con `ctx.waitUntil(close())`.
  - El reporter es Sentry si hay `SENTRY_DSN`, y `noopErrorReporter` si no.
  - `wrangler.jsonc` lleva `compatibility_flags: ["nodejs_compat"]`, `main: "src/main.ts"` y los entornos `staging` (`ENVIRONMENT=staging`) y `production` (`ENVIRONMENT=production`). Los secretos no van en el archivo.
- [ ] **Paso 4: Verificar.**
  - `pnpm --filter @app/api test` PASA.
  - Con `DATABASE_URL` en `apps/api/.dev.vars`, `pnpm --filter @app/api exec wrangler dev` responde a `curl localhost:8787/v1/sistema/estado` con `{"status":"ok","minAppVersion":"0.1.0","environment":"local"}`.
  - Con `docker compose stop postgres`, la misma llamada da 503 `degraded`.
- [ ] **Paso 5: Commit** `feat(api): entrada de Workers, entornos y Sentry`.

---

### Tarea 9: OpenAPI y cliente tipado

**Archivos:**
- Crear: `apps/api/src/scripts/generate-openapi.ts`, `packages/contracts/openapi.json` (generado), `packages/contracts/src/generated/openapi.d.ts` (generado), `packages/contracts/src/client.ts`
- Test: `apps/api/src/client.test.ts`. Es una prueba de la API real con el cliente: vive en `apps/api` porque necesita `createApp`.

**Interfaces:**
- Consume: `createApp` (tarea 6).
- Produce:
  - Script raíz `pnpm contracts:generate`: genera `openapi.json` con `app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'API', version: '1' } })` sobre una app con dependencias en memoria, y después ejecuta `openapi-typescript` hacia `generated/openapi.d.ts`.
  - `createApiClient(baseUrl: string, options?: { fetch?: typeof fetch; timeoutMs?: number }): ApiClient`, con `openapi-fetch` y `paths`, exportado por `@app/contracts/client`. `timeoutMs` vale `10000` por defecto y se aplica con `AbortSignal.timeout`.

- [ ] **Paso 1: Tests que fallan.**
  - `client.test.ts`: `createApiClient('http://api', { fetch: (req) => app.fetch(req) }).GET('/v1/sistema/estado')` devuelve `data.status === 'ok'` y `data.minAppVersion === '0.1.0'`, con el repositorio en memoria a `'0.1.0'`.
  - Con un `fetch` que no responde nunca y `timeoutMs: 50`, la promesa se rechaza o devuelve `error` antes de 500 ms. Ese es el caso 5 del Foco de revisión.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/api test`. Esperado: FALLA.
- [ ] **Paso 3:** implementa el script y el cliente. Ejecuta `pnpm contracts:generate`.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/api test && pnpm contracts:generate && git diff --exit-code packages/contracts`. Esperado: PASA, y el diff sale vacío en la segunda generación.
- [ ] **Paso 5: Commit** `feat(contracts): OpenAPI generado y cliente tipado`.

---

### Tarea 10: Tokens de diseño y componentes base (`@app/ui`)

**Archivos:**
- Crear: `packages/ui/src/{tokens.ts,Button.tsx,Card.tsx,Text.tsx,index.ts}`, `packages/ui/jest.config.js` (preset `jest-expo`)
- Tests: `packages/ui/src/Button.test.tsx`, `packages/ui/src/tokens.test.ts`

**Interfaces:**
- Produce:
  - `colors = { background: '#F3F5F4', text: '#10231F', accent: '#0B6E5F', accentLight: '#DCEFEA', border: '#DDE4E1', textSecondary: '#52625E' } as const`.
  - `fonts = { body: 'Inter', heading: 'SpaceGrotesk' }`: nombres de familia tal como los registran `@expo-google-fonts/inter` y `@expo-google-fonts/space-grotesk`, cargados en la tarea 11.
  - `radius = { sm: 14, md: 16, lg: 18 }`, `controlHeight = { min: 44, default: 48 }` y `spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 }`.
  - `Button(props: { label: string; onPress: () => void; variant?: 'primary' | 'secondary'; disabled?: boolean })`.
  - `Card(props: { children: ReactNode })`.
  - `Text(props: { children: ReactNode; variant?: 'body' | 'heading' | 'secondary' })`.

- [ ] **Paso 1: Tests que fallan.**
  - `tokens.test.ts`: los seis colores con los valores exactos de arriba.
  - `Button.test.tsx`:
    - renderiza `label`;
    - `fireEvent.press` llama a `onPress`;
    - con `disabled` no lo llama y expone `accessibilityState.disabled === true`;
    - el estilo aplanado tiene `minHeight >= 44` y `borderRadius` entre 14 y 18;
    - `primary` usa el fondo `colors.accent`.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/ui test`. Esperado: FALLA.
- [ ] **Paso 3:** implementa con `StyleSheet` de React Native, sin librería de estilos. `Text` con `heading` usa `fonts.heading`.
- [ ] **Paso 4:** ejecuta `pnpm --filter @app/ui test`. Esperado: PASA.
- [ ] **Paso 5: Commit** `feat(ui): tokens de diseño y componentes base`.

---

### Tarea 11: App Expo con navegación vacía, i18n, estado de la API y bloqueo por versión

**Archivos:**
- Crear: la app con `create-expo-app` (plantilla de Expo Router con TypeScript) en `apps/mobile`, y después reemplaza su contenido de ejemplo por:
  - `app/_layout.tsx` y `app/(tabs)/{_layout.tsx,descubrir.tsx,guardados.tsx,mis-viajes.tsx,perfil.tsx}`;
  - `src/config.ts`, `src/lib/{api.ts,i18n.ts,sentry.ts}` y `src/locales/es.json`;
  - `src/features/sistema/{useSystemStatus.ts,UpdateGate.tsx,ApiStatusBanner.tsx,index.ts}`;
  - `app.config.ts`, `jest.config.js` (`jest-expo`) y `.env.example`.
- Tests: `src/features/sistema/UpdateGate.test.tsx`, `app/(tabs)/tabs.test.tsx`

**Interfaces:**
- Consume: `createApiClient` (tarea 9), `isVersionBelow` (tarea 3) y `Button`, `Card`, `Text` y los tokens (tarea 10).
- Produce:
  - En `src/config.ts`: `APP_NAME = 'TravelTrovel'`, `appConfig = { environment: 'local' | 'staging' | 'production', apiUrl: string, sentryDsn?: string }`. Se valida con zod desde `EXPO_PUBLIC_APP_ENV`, `EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_SENTRY_DSN`. Si falta `apiUrl`, la app muestra un error claro, no una pantalla en blanco.
  - `useSystemStatus(): UseQueryResult<SystemStatus>`, con TanStack Query, `retry: 1` y `staleTime: 5 min`.
  - `UpdateGate(props: { currentVersion: string; children: ReactNode })`.
  - Claves i18n en `es.json`:
    - `tabs.discover` "Descubrir", `tabs.saved` "Guardados", `tabs.trips` "Mis viajes", `tabs.profile` "Perfil";
    - `update.title` "Actualiza la app", `update.body` "Esta versión ya no es compatible. Descarga la última para seguir.";
    - `status.offline` "Sin conexión con el servidor", `status.retry` "Reintentar".

- [ ] **Paso 1: Tests que fallan.**
  - `UpdateGate.test.tsx`, con el hook simulado:
    - con `minAppVersion: '1.0.0'` y `currentVersion: '0.9.0'` muestra "Actualiza la app" y **no** los hijos;
    - con `'0.1.0'` y `'0.1.0'` muestra los hijos;
    - con `status: 'degraded'` y `minAppVersion: null` muestra los hijos y el aviso "Sin conexión con el servidor" (caso 1 del Foco de revisión);
    - con la consulta en error de red muestra los hijos, el aviso y un botón "Reintentar" que llama a `refetch` (caso 5).
  - `tabs.test.tsx`: renderiza el layout de pestañas y comprueba los cuatro títulos en este orden: Descubrir, Guardados, Mis viajes, Perfil.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/mobile test`. Esperado: FALLA.
- [ ] **Paso 3: Implementación.**
  - `app/_layout.tsx` carga Inter y Space Grotesk, inicia i18n y Sentry (`@sentry/react-native` solo si hay DSN), y envuelve la app en `QueryClientProvider` y `UpdateGate`.
  - `currentVersion` sale de `expo-constants` (`expoConfig.version`).
  - Cada pestaña muestra su título con `Text variant="heading"` sobre `colors.background`.
  - `ApiStatusBanner` solo se muestra si `environment !== 'production'`, con el texto `API: ok · staging`.
  - Monorepo: si Metro no resuelve los paquetes del workspace, añade `node-linker=hoisted` en `.npmrc` y anótalo en el ADR 0002.
- [ ] **Paso 4: Verificar.**
  - `pnpm --filter @app/mobile test` PASA y `pnpm lint` no da errores (la regla de `fetch` incluida).
  - `pnpm --filter @app/mobile start` con `EXPO_PUBLIC_API_URL` apuntando a `wrangler dev`, abierto en Expo Go en un iPhone de la misma red, muestra las cuatro pestañas y el banner `API: ok · local`.
- [ ] **Paso 5: Commit** `feat(mobile): navegación vacía, i18n, estado de la API y bloqueo por versión`.

---

### Tarea 12: CI en GitHub Actions

**Archivos:**
- Crear: `.github/workflows/ci.yml`

**Interfaces:**
- Consume: los scripts raíz de la tarea 2, `pnpm boundaries` (tarea 4) y `pnpm contracts:generate` (tarea 9).
- Produce: el check `ci`, que se ejecuta en cada `pull_request` y en cada `push` a `main`.

- [ ] **Paso 1: Escribir el workflow.**
  - Usa `ubuntu-latest`, `pnpm/action-setup` y `actions/setup-node` con la versión de `.nvmrc` y caché de pnpm.
  - Servicio `postgres:17` con `POSTGRES_USER/PASSWORD/DB=app`.
  - Pasos en este orden: `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test`, `pnpm --filter @app/api db:migrate` y `pnpm test:int` (los dos con `DATABASE_URL=postgres://app:app@localhost:5432/app`), `pnpm contracts:generate && git diff --exit-code packages/contracts`, `pnpm build`.
- [ ] **Paso 2: Commit** `ci: lint, tipos, fronteras, tests y contrato`.
- [ ] **Paso 3: Verificar que el CI detecta una frontera rota.**
  - En una rama `test/frontera-rota`, haz que `modules/sistema/domain/system-status.ts` importe `drizzle-orm` y abre una PR en borrador. Esperado: el check `ci` falla en `pnpm boundaries` con `domain-is-pure`.
  - Guarda el enlace de esa ejecución para la checklist de la fase. Después cierra la PR sin merge y borra la rama.
- [ ] **Paso 4: Regla de rama.** Crea con `gh api -X POST repos/Jerreramarcia/traveltrovel/rulesets` un ruleset `main-protegida` sobre `refs/heads/main` con: `pull_request` (0 aprobaciones, porque el autor y quien mergea son la misma cuenta), `required_status_checks` con el contexto `ci`, `non_fast_forward` y `deletion`. Esperado: `gh api repos/Jerreramarcia/traveltrovel/rulesets` lo lista, y un `git push` directo a `main` es rechazado.
- [ ] **Paso 5: PR de la fase.** Haz push de `feat/fase-0-cimientos` y abre una PR a `main` con `gh pr create`. El cuerpo resume las tareas 1–12 y termina con `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Esperado: `ci` en verde. **El merge lo hace el usuario.**

---

### Tarea 13: Despliegue en staging y prod, builds de la app y cierre de la fase

Esta tarea empieza después de que el usuario haya mergeado la PR de la tarea 12. Se trabaja en una rama nueva, `feat/fase-0-despliegue`.

**Archivos:**
- Crear: `.github/workflows/deploy.yml`, `apps/mobile/eas.json`, `apps/mobile/e2e/pestanas.yaml`, `docs/fases/fase-0-checklist.md`
- Modificar: `README.md` (cómo arrancar en local y cómo desplegar)

**Interfaces:**
- Consume: los secretos de la tarea 1, `wrangler.jsonc` (tarea 8) y `db:migrate` (tarea 7).
- Produce: la API de staging en `https://<worker>-staging.<cuenta>.workers.dev` y la de prod en `https://<worker>.<cuenta>.workers.dev`. Los perfiles de EAS `development`, `staging` (APK de Android con `EXPO_PUBLIC_APP_ENV=staging` y la URL de staging) y `production`.

- [ ] **Paso 1: Tarea del usuario.** Dale los comandos para cargar los secretos sin pegarlos en el chat. Que los lance él con `!`:
  - `gh secret set CLOUDFLARE_API_TOKEN`, y lo mismo con `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL_STAGING` y `DATABASE_URL_PRODUCTION`;
  - `pnpm --filter @app/api exec wrangler secret put DATABASE_URL --env staging`, y lo mismo con `SENTRY_DSN` y con `--env production`.
- [ ] **Paso 2: Escribir `deploy.yml`.**
  - En `push` a `main`, después de que `ci` pase: `db:migrate` contra `DATABASE_URL_STAGING`, después `wrangler deploy --env staging`, y después una prueba de humo con `curl -fsS <url-staging>/v1/sistema/estado | jq -e '.status == "ok" and .environment == "staging"'`.
  - En `push` de una etiqueta `v*`: lo mismo contra prod.
- [ ] **Paso 3: Verificar staging.** Mergea y haz el push a `main`, siempre por PR mergeada por el usuario. Esperado: el despliegue en verde y la prueba de humo en verde.
- [ ] **Paso 4: Builds de la app.**
  - Android: `eas build --profile staging --platform android` genera un APK. Instalado en un Android físico, muestra las cuatro pestañas y `API: ok · staging`.
  - iPhone: Expo Go con `EXPO_PUBLIC_APP_ENV=staging` y la URL de staging muestra lo mismo.
  - Graba un vídeo corto de los dos.
  - e2e: el flujo de Maestro `apps/mobile/e2e/pestanas.yaml` abre la app, comprueba las cuatro pestañas y el banner de staging, y pasa contra el APK en el Android físico con `maestro test`. En el CI no se ejecuta: no hay dispositivo en el plan gratuito.
- [ ] **Paso 5: Verificar el bloqueo por versión de punta a punta.**
  - En la base de datos de staging: `UPDATE sistema.settings SET value = '9.0.0' WHERE key = 'min_app_version'`. Esperado: al reabrir, la app muestra "Actualiza la app".
  - Vuelve a poner `'0.1.0'`.
- [ ] **Paso 6: Verificar prod.** Crea la etiqueta `v0.1.0` y haz push. Esperado: despliegue y prueba de humo de prod en verde.
- [ ] **Paso 7: Checklist de la fase.** `docs/fases/fase-0-checklist.md` lleva una casilla por cada punto de "hecho" del spec (§8.3), con su evidencia:
  - enlace al CI en verde;
  - enlace a la ejecución que falló por la frontera (tarea 12);
  - URL de staging y de prod;
  - vídeo en iPhone y Android;
  - prueba del bloqueo por versión.

  Abre la PR. El usuario aprueba la checklist y hace el merge.
- [ ] **Paso 8: Commit** `ci(deploy): staging y prod en Workers, perfiles de EAS y checklist de la fase 0`.
