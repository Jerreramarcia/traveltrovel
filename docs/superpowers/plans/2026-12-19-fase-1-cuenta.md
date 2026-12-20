# Fase 1 · Cuenta: plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** una persona crea su cuenta desde el iPhone y la gestiona entera:
- registro, verificación por código, entrar con correo o con Google;
- recuperar y cambiar la contraseña, y cuentas conectadas;
- perfil, primeros pasos y ajustes;
- descargar sus datos y borrar la cuenta.

Todo a coste cero y con el proveedor de auth desacoplado.

**Arquitectura:**
- La app solo habla con nuestra API.
- El módulo `identidad` usa el puerto `AuthProvider`, con dos adaptadores: Neon Auth (Better Auth gestionado), que llama a su REST desde el Worker, y uno en memoria para los tests.
- Un middleware de `platform/` valida el JWT de acceso con una función que se le inyecta, y deja en el contexto un `AuthenticatedUser`.
- `perfil` y `soporte-legal` reaccionan a los eventos de dominio de `identidad` a través de un bus en proceso.
- `perfil` orquesta la descarga de datos y el borrado de la cuenta.

**Stack:** lo de la fase 0, más:
- API: `jose` para validar el JWT con el JWKS.
- App: `expo-secure-store`, `expo-web-browser`, `expo-sharing` y `expo-file-system` (todos incluidos en Expo Go), y `react-hook-form`.

**Spec:** `docs/superpowers/specs/2026-12-19-fase-1-cuenta-design.md` (aprobado el 2026-12-19). Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md`. Lee los dos antes de empezar.

## Restricciones globales

Siguen vigentes todas las de la fase 0 (`docs/superpowers/plans/2026-12-19-fase-0-cimientos.md`, «Restricciones globales»):
- coste cero;
- solo la cuenta `Jerreramarcia`;
- autor `Jota <jerreramarcia@gmail.com>`;
- Claude no hace merge;
- identificadores en inglés y módulos y esquemas en español;
- TypeScript estricto;
- versiones exactas;
- nada nativo que no traiga Expo Go.

Además:
- **La app nunca importa nada del proveedor de auth.** Ningún archivo fuera de `apps/api/src/modules/identidad/infrastructure/neon/` conoce URLs, cookies ni rutas de Neon Auth.
- **Ni el correo de una persona ni ningún token van a logs, a Sentry ni a respuestas de error.** Se usa el helper `redact` de la tarea 2.
- Códigos de 6 dígitos para verificar el correo y recuperar la contraseña. Caducan a los **5 minutos**, la vida que fija Neon Auth.
- Contraseña: de 8 a 128 caracteres, con al menos una letra y un número (boceto 47: «Usa letras y números»).
- Usuario (`username`): de 3 a 30 caracteres, solo `a-z`, `0-9`, `.` y `_`, único sin distinguir mayúsculas.
- Idiomas: `es`, `en`, `pt`, `fr`, `de` e `it` (la interfaz solo está traducida al `es`). Monedas: `EUR`, `USD`, `GBP` y `JPY`.
- Documentos legales y sus versiones vigentes:
  - `terminos-uso@2026-12-19`;
  - `privacidad@2026-12-19`;
  - `mayoria-edad@2026-12-19`, que es la casilla de 18 años.
- Apple aparece desactivado, con el texto «Muy pronto». Google usa las claves compartidas de Neon.
- La capa `application` **no** importa `@app/contracts`: usa tipos propios, y `http/` los traduce (decisión pendiente de la fase 0, cerrada aquí).
- Prefijo de rutas: `/v1/identidad/*`, `/v1/perfil/*` y `/v1/legal/*`. Rutas privadas con `Authorization: Bearer <accessToken>`.
- Códigos de error nuevos, que se añaden a `ERROR_CODES`:
  - `UNAUTHENTICATED` (401);
  - `FORBIDDEN` (403);
  - `RATE_LIMITED` (429);
  - `INVALID_CREDENTIALS` (401);
  - `INVALID_CODE` (400);
  - `EXPIRED_CODE` (400);
  - `WEAK_PASSWORD` (400);
  - `USERNAME_TAKEN` (409);
  - `LAST_LOGIN_METHOD` (409);
  - `GOOGLE_EMAIL_CONFLICT` (409);
  - `AUTH_PROVIDER_UNAVAILABLE` (503).

## Foco de revisión

1. **Token de acceso caducado, mal firmado, de otra rama de Neon, o JWKS que no responde.**
   - La API responde 401 `UNAUTHENTICATED`, nunca 500, y no filtra el motivo.
   - La app renueva una sola vez. Si vuelve a fallar, cierra la sesión y lleva a Entrar.
   - Tareas 6 y 11.
2. **Código equivocado, caducado o probado muchas veces.**
   - Responde `INVALID_CODE` o `EXPIRED_CODE`.
   - A partir del intento 6 en 10 minutos (por correo e IP) responde 429 `RATE_LIMITED`.
   - La app permite reenviar el código a los 30 s.
   - Tareas 4, 6 y 11.
3. **Registrarse o recuperar la contraseña con un correo que ya existe, o que no existe.**
   - La respuesta HTTP es idéntica en los dos casos: no revela si hay cuenta.
   - Tareas 4 y 6.
4. **El proveedor cae a mitad del registro**, o se crea la identidad y falla el alta del perfil.
   - Nunca queda una identidad sin perfil: el perfil se crea **de forma perezosa e idempotente** en la primera petición autenticada si no existe (`ensureProfile`).
   - Si el proveedor no responde, se devuelve 503 `AUTH_PROVIDER_UNAVAILABLE`.
   - Tareas 4 y 7.
5. **Nombres de usuario que colisionan o son inválidos.**
   - `"Juanma"` y `"juanma"` son el mismo usuario.
   - `"ju"`, `"juan ma"` y `"juán"` se rechazan.
   - Al generar el usuario desde el nombre `"José Ñúñez"` sale `"jose.nunez"`, y `"jose.nunez2"` si ya existe.
   - Tarea 7.

---

## Estructura de archivos

```
apps/api/src/
  platform/
    errors.ts               # + mapeo de HTTPException, 401/403/409/429/503 de DomainError con status
    redact.ts               # redact(): quita correos, tokens y params de DrizzleQueryError
    validation.ts           # defaultHook → 400 INVALID_REQUEST
    events.ts               # EventBus en proceso (publish/subscribe síncrono)
    auth-middleware.ts      # requireAuth(verify) → c.var.user: AuthenticatedUser
    rate-limit.ts           # puerto RateLimiter + adaptador elegido en la tarea 6
  modules/identidad/
    domain/                 # credenciales, reglas de contraseña, eventos AccountRegistered/AccountDeleted
    application/            # puerto AuthProvider, casos de uso, auth-provider.contract.ts
    infrastructure/neon/    # NeonAuthProvider (fetch + jose), único que conoce Neon
    infrastructure/in-memory-auth-provider.ts
    http/routes.ts          # /v1/identidad/*
    index.ts
  modules/perfil/           # perfiles, ensureProfile, exportar datos, borrar cuenta
  modules/soporte-legal/    # aceptaciones de documentos
packages/contracts/src/
  schemas.ts                # reglas de campo en zod puro (email, password, username…) → export "./schemas"
  identidad.ts  perfil.ts  legal.ts
apps/mobile/
  src/lib/session.ts        # tokens en expo-secure-store
  src/lib/api.ts            # cliente con Bearer y renovación única ante 401
  src/features/identidad/   # contexto de sesión, pantallas de auth, Google
  src/features/perfil/      # perfil, primeros pasos, ajustes, datos, borrar cuenta
  app/(auth)/…  app/(tabs)/perfil.tsx  app/ajustes/…
docs/adr/0003-auth-neon-via-api.md
```

---

### Task 1: Prueba de concepto de Neon Auth vía API (gate de la fase)

Esta tarea la hace el **controlador con el usuario**: el usuario lee los códigos en su Gmail y hace el login de Google en el iPhone. No la hace un subagente.

**Files:**
- Create: `docs/adr/0003-auth-neon-via-api.md`
- Create (desechable, no se commitea): un Worker de prueba en `C:\Users\jerre\AppData\Local\Temp\claude\…\scratchpad\auth-spike\`

**Interfaces:**
- Produces: el ADR 0003, con todo lo que las tareas 5 y 11 necesitan saber del proveedor:
  - las rutas REST exactas de Neon Auth para cada operación de `AuthProvider`;
  - la cabecera `Origin` aceptada;
  - el nombre de la cookie de sesión, y cómo se obtiene el JWT (ruta y forma);
  - los claims del JWT (`sub`, `email`, verificación) y la URL del JWKS;
  - cómo se canjea `neon_auth_session_verifier`;
  - cómo se borra un usuario desde el servidor;
  - cómo marca un test un usuario como verificado sin leer el correo (para la tarea 5);
  - el procesador medido por petición.

- [ ] **Step 1: habilitar Neon Auth** en las ramas `staging` y `ci-auth`. Crea `ci-auth` desde `staging` si no existe. Para cada rama: `neon neon-auth enable --branch <rama>` y `neon neon-auth config email-password update --enabled`, con la verificación **opcional**. Añade como dominio de confianza `https://app-api-staging.jerreramarcia.workers.dev`. Anota en el ADR las URLs de auth y de JWKS de cada rama, que no son secretas.
- [ ] **Step 2: escribir el Worker de prueba.** Con `fetch` directo, sin SDK, contra la rama `staging`, recorre: `sign-up/email` → enviar el código de verificación → `verify-email` con el código que dicta el usuario → `sign-in/email` → obtener el JWT → validarlo con `jose` y el JWKS → renovar → `change-password` → `sign-out` → borrar el usuario. Despliégalo con `wrangler deploy --name app-auth-spike`.
- [ ] **Step 3: medir el procesador** de cada operación con `wrangler tail` (o en Observability del panel de Cloudflare). Criterio: ninguna pasa de 10 ms de CPU. Anota la medida de cada una.
- [ ] **Step 4: Google desde Expo Go.**
  1. El Worker de prueba expone una ruta `iniciar`, que pide a Neon la URL de Google con `callbackURL` = la ruta `vuelta` del propio Worker.
  2. `vuelta` reenvía el verificador a `exp://…/--/auth/google` (página de rebote; solo se admiten los esquemas `exp` y `traveltrovel`).
  3. Una pantalla mínima de la app lo abre con `WebBrowser.openAuthSessionAsync` y canjea el verificador.
  4. El usuario lo prueba en su iPhone.
- [ ] **Step 5: decidir.**
  - Si todo pasa: escribe el ADR 0003 (contexto, decisión, alternativas A y B del spec §6, consecuencias y todo lo de «Produces»), borra el Worker de prueba con `wrangler delete --name app-auth-spike` y haz commit del ADR.
  - Si algo falla: **para y vuelve al usuario** con lo medido y con el plan B (spec §6.B). No sigas con la tarea 2.

```bash
git add docs/adr/0003-auth-neon-via-api.md
git commit -m "docs(adr): auth con Neon Auth a través de la API" -- docs/adr/0003-auth-neon-via-api.md
```

### Task 2: Plataforma: errores, validación, redacción y eventos

Cierra los pendientes de la fase 0 y prepara lo que usan todos los módulos.

**Files:**
- Modify: `apps/api/src/platform/errors.ts`, `apps/api/src/platform/observability.ts`, `apps/api/src/app.ts`, `packages/contracts/src/errors.ts`, `packages/shared/src/domain-error.ts`
- Create: `apps/api/src/platform/redact.ts`, `apps/api/src/platform/validation.ts`, `apps/api/src/platform/events.ts` y sus `*.test.ts`

**Interfaces:**
- Produces:
  - `DomainError(code, message, status?: 400 | 401 | 403 | 404 | 409 | 429 | 503)`: `status` es 400 por defecto, y `onError` lo usa;
  - `ERROR_CODES`, con los códigos de las Restricciones globales;
  - `redact(value: unknown): unknown`: copia profunda que sustituye los correos por `«email»` y, en las claves `token`, `accessToken`, `refreshToken`, `password`, `authorization`, `cookie` y `verifier`, el valor por `«redacted»`. En un mensaje de `DrizzleQueryError`, elimina el sufijo `params: …`;
  - `defaultHook`: un hook de `OpenAPIHono` que convierte un fallo de validación en un 400 `INVALID_REQUEST`, con un `message` que nombra los campos y no sus valores;
  - `createEventBus(): EventBus`, con `publish<E extends DomainEvent>(event: E): Promise<void>` y `subscribe(type: E["type"], handler: (e: E) => Promise<void>): void`. Es síncrono: `publish` espera a todos los handlers en orden, y si uno lanza, el error se propaga;
  - `DomainEvent = { type: string; occurredAt: Date }`, en `@app/shared`.

- [ ] **Step 1: tests que fallan.**
  - `redact({ email: "a@b.co", nested: { refreshToken: "x" } })` → `{ email: "«email»", nested: { refreshToken: "«redacted»" } }`.
  - `redact(new Error('Failed query: select 1\nparams: a@b.co,1'))` deja un mensaje sin `params:` y sin el correo.
  - El cuerpo inválido de una ruta de prueba responde 400 `INVALID_REQUEST`, sin el valor enviado.
  - `throw new HTTPException(401)` → 401 con un JSON `ErrorResponse` (código `UNAUTHENTICATED`).
  - `new DomainError("USERNAME_TAKEN", "…", 409)` → 409.
  - Un handler del bus que lanza hace que `publish` rechace.
- [ ] **Step 2:** ejecuta `pnpm --filter @app/api test` y comprueba que **fallan**.
- [ ] **Step 3: implementar.** `createLoggingErrorReporter` y `onError` pasan todo por `redact` antes de registrar. `createApp` usa `new OpenAPIHono({ defaultHook })`.
- [ ] **Step 4:** ejecuta `pnpm --filter @app/api test` y `pnpm lint typecheck boundaries`: todo en verde.
- [ ] **Step 5: commit:** `feat(api): errores con estado, validación, redacción de logs y bus de eventos`.

### Task 3: Contratos de `identidad`, `perfil` y `legal`

**Files:**
- Create: `packages/contracts/src/schemas.ts`, `identidad.ts`, `perfil.ts`, `legal.ts` y sus tests
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/package.json` (export `./schemas`) y `tooling/boundaries/.dependency-cruiser.cjs` (la regla `mobile-contracts-client-only` admite también `@app/contracts/schemas`), con un fixture nuevo `ok-contracts-schemas.ts`.

**Interfaces:**
- Produces, en `schemas.ts` (zod puro, sin `@hono/zod-openapi`, para que la app lo pueda importar):
  - `EmailSchema`, `PasswordSchema`, `UsernameSchema`, `OtpCodeSchema` (`/^\d{6}$/`);
  - `LanguageSchema`, `CurrencySchema`;
  - `PreferencesSchema`: `{ interests: string[]; budgetPerTrip: number | null; intent: ("plan" | "publish")[]; notifications: { tripExpenses, bookings, salesAndReviews, newsByEmail, weeklySummary: boolean }; privacy: { publicProfile, showPersonalTrips, findableByEmail, stripPhotoLocation: boolean } }`, con valores por defecto;
  - `LEGAL_DOCUMENTS`, con las versiones de las Restricciones globales.
- Produces, las rutas (`createRoute`) con sus esquemas:
  - `identidad`:
    - `POST /v1/identidad/registro`: `{ name, email, password, acceptedDocuments: string[] }`;
    - `POST /v1/identidad/verificar`: `{ email, code }` → `Session`;
    - `POST /v1/identidad/reenviar-codigo`: `{ email }`;
    - `POST /v1/identidad/entrar`: `{ email, password }` → `Session`;
    - `POST /v1/identidad/renovar`: `{ refreshToken }` → `Session`;
    - `POST /v1/identidad/salir`;
    - `POST /v1/identidad/recuperar`: `{ email }`;
    - `POST /v1/identidad/nueva-clave`: `{ email, code, password }`;
    - `POST /v1/identidad/cambiar-clave`: `{ currentPassword, newPassword }` → `Session` (Neon invalida la sesión actual y da una nueva; ADR 0003);
    - `GET /v1/identidad/cuentas`: `{ methods: ("password" | "google")[] }`;
    - `DELETE /v1/identidad/cuentas/google`;
    - `GET /v1/identidad/google/iniciar?returnTo=` → `{ url, challenge }` (JSON, no 302; ADR 0003);
    - `GET /v1/identidad/google/vuelta` → HTML de rebote;
    - `POST /v1/identidad/google/canjear`: `{ verifier, challenge }` → `Session`.
  - `Session` = `{ accessToken, accessTokenExpiresAt (ISO), refreshToken, user: { id (uuid del perfil), emailVerified } }`.
  - `perfil`:
    - `GET /v1/perfil/yo` → `Profile`;
    - `PATCH /v1/perfil/yo`: `ProfilePatch`;
    - `GET /v1/perfil/{username}` → `PublicProfile`;
    - `GET /v1/perfil/yo/datos` → `DataExport` (JSON);
    - `DELETE /v1/perfil/yo`: `{ confirmation: "ELIMINAR" }` → 204.
  - `legal`: `GET /v1/legal/documentos` → `{ documents: { id, version, title }[] }`.

- [ ] **Step 1: tests que fallan.**
  - `PasswordSchema` acepta `"viaje2026"` y rechaza `"corta1"`, `"solosletras"` y `"12345678"`.
  - `UsernameSchema` rechaza `"ju"`, `"juan ma"`, `"juán"` y `"Juanma"`; la normalización a minúsculas la hace la API, y el esquema exige que ya llegue en minúsculas.
  - `OtpCodeSchema` rechaza `"12345"` y `"12a456"`.
  - `PreferencesSchema.parse({})` devuelve los valores por defecto completos.
  - `RegisterRequest` exige que `acceptedDocuments` incluya los tres documentos.
  - El fixture de fronteras: importar `@app/contracts/schemas` desde la app **pasa**, e importar `@app/contracts` **falla**.
- [ ] **Step 2:** ejecuta `pnpm --filter @app/contracts test` y `pnpm --filter @app/boundaries test` y comprueba que fallan.
- [ ] **Step 3: implementar.** Los esquemas OpenAPI reutilizan los de `schemas.ts` con `.openapi()`. Regenera el OpenAPI y el cliente con el script de la fase 0.
- [ ] **Step 4:** tests, `pnpm boundaries` y la deriva del contrato (`git status --porcelain` limpio tras regenerar), todo en verde.
- [ ] **Step 5: commit:** `feat(contracts): rutas y esquemas de identidad, perfil y legal`.

### Task 4: Módulo `identidad`: puerto, casos de uso y adaptador en memoria

**Files:**
- Create: `apps/api/src/modules/identidad/{domain,application,infrastructure,http}/…` e `index.ts`
- Create: `application/auth-provider.contract.ts`, la batería reutilizable, y `infrastructure/in-memory-auth-provider.test.ts`, que la pasa

**Interfaces:**
- Consumes: `DomainError` con status, `EventBus` y `DomainEvent` (tarea 2).
- Produces:
  - **El puerto** (`application/auth-provider.ts`). Todos los métodos son asíncronos y devuelven `Result<T, AuthError>`:
    - `register(input: { name: string; email: string; password: string }): Result<{ authId: string }, AuthError>`, que no revela si el correo existe: si ya existía, devuelve `ok` sin crear nada;
    - `sendVerificationCode(email: string)`;
    - `verifyEmail(email: string, code: string): Result<ProviderSession>`;
    - `signIn(email: string, password: string): Result<ProviderSession>`;
    - `refresh(refreshToken: string): Result<ProviderSession>`;
    - `signOut(refreshToken: string)`;
    - `requestPasswordReset(email: string)`, que tampoco revela si el correo existe;
    - `resetPassword(email: string, code: string, newPassword: string)`;
    - `changePassword(refreshToken: string, current: string, next: string): Result<ProviderSession>`, que cierra todas las demás sesiones, incluida la del `refreshToken` recibido, y devuelve una sesión nueva;
    - `listLoginMethods(authId: string): Result<("password" | "google")[]>`;
    - `unlinkGoogle(authId: string)`, que falla con `LAST_LOGIN_METHOD` si es el único método;
    - `startGoogle(callbackUrl: string): Result<{ redirectUrl: string; challenge: string }>`;
    - `exchangeGoogle(verifier: string, challenge: string): Result<ProviderSession>`;
    - `verifyAccessToken(token: string): Result<{ authId: string; email: string; emailVerified: boolean }>`;
    - `deleteIdentity(authId: string)`.
  - `ProviderSession = { authId; accessToken; accessTokenExpiresAt: Date; refreshToken; emailVerified; isNewUser: boolean }`.
  - `AuthError`, con los códigos de las Restricciones globales.
  - **Los eventos**: `AccountRegistered { type: "identidad.AccountRegistered"; authId; name; email; acceptedDocuments: string[] }` y `AccountDeleted { type: "identidad.AccountDeleted"; authId; profileId }`.
  - **Los casos de uso**: `registerAccount` (publica `AccountRegistered`), `verifyEmail`, `signIn`, `refreshSession`, `signOut`, `requestPasswordReset`, `resetPassword`, `changePassword`, `listLoginMethods`, `unlinkGoogle`, `startGoogle` y `exchangeGoogle`. Los dos últimos publican `AccountRegistered` cuando `isNewUser`, con `acceptedDocuments` vacío; la aceptación se pide después en la app.
  - `InMemoryAuthProvider`:
    - el código es siempre `"123456"`;
    - expone `expireCodes()` y `outage(on: boolean)` para los tests;
    - emite tokens `mem.<authId>.<n>`.
  - `index.ts` exporta el puerto, los casos de uso, `registerIdentidadRoutes` (tarea 6), `InMemoryAuthProvider` y `runAuthProviderContract`.

- [ ] **Step 1: tests que fallan.** `auth-provider.contract.ts` exporta `runAuthProviderContract(name, makeProvider, helpers: { readCode?(email): Promise<string>; markVerified(email): Promise<void> })`, con estos casos. Los casos 1, 3 y 7 se saltan, con un aviso visible, si el adaptador no da `readCode` o `expireCodes` (Neon guarda los códigos cifrados; ADR 0003):
  1. registro y verificación con el código correcto → sesión con `emailVerified: true`;
  2. código equivocado → `INVALID_CODE`;
  3. código caducado → `EXPIRED_CODE` (en memoria, con `expireCodes()`);
  4. contraseña mala → `INVALID_CREDENTIALS`;
  5. registrar dos veces el mismo correo → la segunda respuesta es `ok` e indistinguible de la primera;
  6. `requestPasswordReset` con un correo inexistente → `ok`;
  7. reset con código → entrar con la nueva funciona y con la vieja falla;
  8. `changePassword` → el `refreshToken` de otra sesión deja de renovar;
  9. `refresh` con un token inválido → `UNAUTHENTICATED`;
  10. `verifyAccessToken` de un token emitido → `authId` y `email` correctos;
  11. `unlinkGoogle` sin Google → `LAST_LOGIN_METHOD`;
  12. `deleteIdentity` → entrar después falla con `INVALID_CREDENTIALS`.

  Tests de los casos de uso con el adaptador en memoria:
  - `registerAccount` publica `AccountRegistered` con los documentos;
  - con `outage(true)` → `AUTH_PROVIDER_UNAVAILABLE` y no se publica nada.
- [ ] **Step 2:** ejecuta `pnpm --filter @app/api test` y comprueba que fallan.
- [ ] **Step 3:** implementa el dominio, los casos de uso y `InMemoryAuthProvider`.
- [ ] **Step 4:** tests en verde, y `pnpm lint typecheck boundaries` también.
- [ ] **Step 5: commit:** `feat(identidad): puerto AuthProvider, casos de uso y adaptador en memoria`.

### Task 5: Adaptador `NeonAuthProvider` y su test de contrato en el CI

**Files:**
- Create: `apps/api/src/modules/identidad/infrastructure/neon/neon-auth-provider.ts`, `neon-auth-provider.int.test.ts` y `neon-test-helpers.ts`
- Modify: `apps/api/src/platform/config.ts` (variables nuevas), `apps/api/.env.example`, `apps/api/wrangler.jsonc` (las URLs no secretas en `vars` por entorno), `.github/workflows/ci.yml` (job `auth-contract`), `tooling/boundaries/.dependency-cruiser.cjs` (`jose` entra en `sdk-only-in-adapters`) y `apps/api/package.json` (`jose` con la versión exacta)

**Interfaces:**
- Consumes:
  - el ADR 0003 (tarea 1): rutas, `Origin`, cookie, JWT, verificador y borrado;
  - `runAuthProviderContract` (tarea 4).
- Produces:
  - `new NeonAuthProvider({ authUrl: string; jwksUrl: string; origin: string; admin: { email: string; password: string }; fetch?: typeof fetch })`. `admin` es la cuenta de servicio con rol `admin` que usa `deleteIdentity` (`POST /admin/remove-user`). Solo usa `fetch` y `jose` (`createRemoteJWKSet` y `jwtVerify`). El refresh token es el token de sesión de Neon.
  - En la config, `NEON_AUTH_URL`, `NEON_AUTH_JWKS_URL` y `AUTH_ORIGIN` (en `vars`), y los secretos `AUTH_ADMIN_EMAIL` y `AUTH_ADMIN_PASSWORD`, validados con zod. Sin ellos la API no arranca.
  - Los helpers del test, según el ADR 0003: sin `readCode`; `markVerified` por SQL a la rama `ci-auth` (`DATABASE_URL_CI_AUTH`). La cuenta de servicio del test se crea en `beforeAll` con un correo aleatorio y se promueve a `admin` por SQL. Contra `ci-auth` se envía `Origin: http://localhost`.

- [ ] **Step 1: test que falla.** `neon-auth-provider.int.test.ts` llama a `runAuthProviderContract("neon", …)` contra la rama `ci-auth`. Se salta, con un aviso visible, si falta `NEON_AUTH_URL_CI`. Usa correos `ci+<uuid>@example.test` y borra cada usuario en `afterEach`.
- [ ] **Step 2:** ejecuta `pnpm --filter @app/api test:int` con las variables de `ci-auth` y comprueba que falla.
- [ ] **Step 3:** implementa el adaptador. Traduce cada error de Neon a `AuthError`. Un timeout o un 5xx pasa a `AUTH_PROVIDER_UNAVAILABLE`. Ningún mensaje de error incluye el correo.
- [ ] **Step 4:** los 12 casos en verde contra `ci-auth`. Añade el job `auth-contract` al CI:
  - se lanza en las PRs que tocan `modules/identidad/` y en los push a `main`;
  - usa los secretos `NEON_AUTH_URL_CI`, `NEON_AUTH_JWKS_URL_CI` y `DATABASE_URL_CI_AUTH`, que **carga el usuario** (el controlador le da el script);
  - entra en el ruleset `main-protegida` como check obligatorio (lo añade el controlador al abrir la PR).
- [ ] **Step 5: commit:** `feat(identidad): adaptador de Neon Auth con test de contrato`.

### Task 6: Rutas de `identidad`, middleware de sesión y límite de peticiones

**Files:**
- Create: `apps/api/src/platform/auth-middleware.ts`, `apps/api/src/platform/rate-limit.ts`, `apps/api/src/modules/identidad/http/routes.ts` y sus tests
- Modify: `apps/api/src/app.ts`, `apps/api/src/main.ts` y `apps/api/wrangler.jsonc`

**Interfaces:**
- Consumes: los casos de uso de la tarea 4, las rutas de la tarea 3 y `NeonAuthProvider` de la tarea 5.
- Produces:
  - `requireAuth(verify: (token: string) => Promise<AuthenticatedUser | null>)`, un middleware de Hono:
    - sin Bearer o con un token inválido, responde 401 `UNAUTHENTICATED`;
    - si es válido, deja `c.var.user`;
    - `AuthenticatedUser = { authId: string; email: string; emailVerified: boolean }`;
    - `profileId` lo añade `perfil` en la tarea 7, porque `platform` no conoce los módulos.
  - `RateLimiter`: `{ hit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean }> }`. El adaptador sale de este orden:
    - el binding `ratelimits` de Workers (funciona en el plan Free; es aproximado y solo admite periodos de 10 o 60 s; ADR 0003). Un binding por límite, con periodo de 60 s y el límite escalado; el adaptador en memoria de los tests sí respeta la ventana exacta.
  - Los límites:
    - `entrar`, `verificar`, `nueva-clave` y `cambiar-clave`: 5 por cada 10 minutos, por correo e IP;
    - `registro`, `reenviar-codigo` y `recuperar`: 3 por cada 10 minutos, por correo, y 20 por hora, por IP.
  - `registerIdentidadRoutes(app, deps: { auth: AuthProvider; events: EventBus; rateLimiter: RateLimiter; publicBaseUrl: string; profiles: ProfileIdResolver })`.
  - `ProfileIdResolver = (authId: string, hint: { name: string }) => Promise<string>` es un puerto de `identidad` (`application/profile-id-resolver.ts`) y alimenta `Session.user.id`. En esta tarea los tests usan una versión falsa que devuelve un UUID fijo por `authId`; la implementación real llega en la tarea 7 (`ensureProfile`), y la conecta `main.ts`.
  - `google/iniciar`, `google/vuelta` y `google/canjear`:
    - `iniciar` responde JSON `{ url, challenge }`; `canjear` recibe `{ verifier, challenge }` (ADR 0003);
    - `returnTo` admite `traveltrovel://…` siempre y `exp://…` solo fuera de producción; cualquier otro valor da 400;
    - `vuelta` devuelve un HTML sin scripts de terceros, que redirige a `returnTo` con el verificador. `returnTo` se guarda firmado (HMAC con `AUTH_STATE_SECRET`) en el parámetro `state`, y no en una cookie.

- [ ] **Step 1: tests que fallan** (Hono `app.request` con el adaptador en memoria).
  - Para cada ruta, el caso feliz y su error principal.
  - `GET /v1/perfil/yo` sin token, con `Bearer basura` o con un token caducado → 401 `UNAUTHENTICATED`, sin detalle.
  - El sexto `entrar` en 10 minutos → 429 `RATE_LIMITED`.
  - `registro` con un correo existente y con uno nuevo → misma respuesta (estado y cuerpo).
  - `google/iniciar?returnTo=https://evil.example` → 400.
  - `vuelta` con un `state` manipulado → 400.
  - Ninguna respuesta de error contiene el correo enviado.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. `main.ts` compone `NeonAuthProvider` y el `RateLimiter` elegido. `AUTH_STATE_SECRET` es un secreto nuevo: va al `.env.example` y a la config, y lo carga el usuario en los dos Workers con un script.
- [ ] **Step 4:** tests, lint, tipos, fronteras y `test:int`, todo en verde.
- [ ] **Step 5: commit:** `feat(identidad): rutas, sesión por Bearer y límite de peticiones`.

### Task 7: Módulo `perfil`: datos, alta idempotente y usuario único

**Files:**
- Create: `apps/api/src/modules/perfil/…` con `domain/username.ts`, `application/profile-repository.ts` y `profile-repository.contract.ts`, `infrastructure/drizzle-profile-repository.ts`, `infrastructure/in-memory-profile-repository.ts` e `infrastructure/schema.ts`, `http/routes.ts` e `index.ts`
- Create: la migración de Drizzle del esquema `perfil`
- Modify: `apps/api/drizzle.config.ts` (`schemaFilter` sin `neon_auth`), `app.ts` y `main.ts`

**Interfaces:**
- Consumes: `AccountRegistered` (tarea 4), `requireAuth` (tarea 6) y `PreferencesSchema` (de los tipos propios del dominio, sin importar el contrato).
- Produces:
  - La tabla `perfil.profiles`:
    - `id uuid` (v7, primaria);
    - `auth_id text unique not null`;
    - `name text not null`;
    - `username text not null`, con índice único sobre `lower(username)`;
    - `city text`, `bio text`;
    - `language text not null default 'es'`;
    - `currency text not null default 'EUR'`;
    - `preferences jsonb not null`;
    - `onboarding_completed_at timestamptz`;
    - `deleted_at timestamptz`;
    - `created_at` y `updated_at`.
  - `generateUsername(name: string, isTaken: (u: string) => Promise<boolean>): Promise<string>`: quita las tildes, pasa a minúsculas y cambia los espacios por `.`. Si el resultado es inválido o tiene menos de 3 caracteres, usa `viajero`. Si está cogido, añade sufijos `2`, `3`…
  - `ensureProfile(authId, hint: { name: string }): Promise<Profile>`: idempotente. Lo usan el handler de `AccountRegistered` y el resolvedor de `profileId`.
  - `ProfileIdResolver` para la tarea 6.
  - `requireProfile`: un middleware, detrás de `requireAuth`, que hace `ensureProfile` y deja `c.var.profile`. Si el perfil tiene `deleted_at`, responde 401 `UNAUTHENTICATED`: el JWT de una cuenta borrada sigue siendo válido hasta 15 minutos (ADR 0003).
  - Las rutas `GET/PATCH /v1/perfil/yo` y `GET /v1/perfil/{username}`. La pública da 404 si `deleted_at` o si `preferences.privacy.publicProfile` es `false`. Los contadores de planes, viajeros y viajes salen a `0`.

- [ ] **Step 1: tests que fallan.**
  - Batería del repositorio, que pasan el adaptador en memoria y el de Drizzle.
  - `generateUsername("José Ñúñez", taken)` → `"jose.nunez"`, y `"jose.nunez2"` si el primero está cogido.
  - `generateUsername("李", …)` → `"viajero"`.
  - `PATCH` con `username: "Juanma"` cuando existe `"juanma"` → 409 `USERNAME_TAKEN`.
  - Con `"ju"` → 400 `INVALID_REQUEST`.
  - Dos `ensureProfile` concurrentes para el mismo `authId` → un único perfil.
  - Una petición autenticada sin perfil → se crea en ese momento (Foco de revisión 4).
  - Una petición autenticada con el perfil borrado (`deleted_at`) → 401 `UNAUTHENTICATED`, y no se crea otro perfil.
- [ ] **Step 2:** comprueba que fallan (`test` y `test:int`).
- [ ] **Step 3:** implementa y genera la migración. `ensureProfile` usa `insert … on conflict (auth_id) do nothing` y luego `select`.
- [ ] **Step 4:** todo en verde, incluida la deriva de migraciones del CI.
- [ ] **Step 5: commit:** `feat(perfil): perfil con alta idempotente, usuario único y perfil público`.

### Task 8: Módulo `soporte-legal`: documentos y aceptaciones

**Files:**
- Create: `apps/api/src/modules/soporte-legal/…`, con el mismo patrón que `perfil`, y su migración

**Interfaces:**
- Consumes: `AccountRegistered` y `LEGAL_DOCUMENTS`, este último copiado como constante de dominio y con un test que compara las dos listas.
- Produces:
  - La tabla `soporte_legal.acceptances`: `profile_id uuid`, `document text`, `version text` y `accepted_at timestamptz`, con primaria (`profile_id`, `document`, `version`).
  - El handler de `AccountRegistered`, que guarda cada documento aceptado en su versión vigente.
  - `listAcceptances(profileId)` para la exportación.
  - `GET /v1/legal/documentos`.
  - `POST /v1/legal/aceptar`: `{ documents: string[] }`, privada; la usan los usuarios nuevos de Google. Ruta nueva: añádela al contrato en esta tarea.

- [ ] **Step 1: tests que fallan.**
  - Un registro con los 3 documentos → 3 aceptaciones con las versiones vigentes.
  - Aceptar dos veces → no se duplica.
  - Un documento desconocido → 400.
  - La batería del repositorio con los dos adaptadores.
- [ ] **Step 2:** comprueba que fallan. **Step 3:** implementa. **Step 4:** todo en verde.
- [ ] **Step 5: commit:** `feat(soporte-legal): documentos versionados y registro de aceptaciones`.

### Task 9: Descargar mis datos y eliminar la cuenta

**Files:**
- Create: `apps/api/src/modules/perfil/application/export-data.ts`, `delete-account.ts` y sus tests; `apps/api/src/platform/data-export.ts`
- Modify: los `index.ts` de `perfil`, `soporte-legal` e `identidad`

**Interfaces:**
- Produces:
  - `DataExportRegistry`, en `platform/`: `register(section: string, exporter: (ctx: { profileId: string; authId: string }) => Promise<unknown>)` y `collect(ctx): Promise<Record<string, unknown>>`. Cada módulo registra su sección; en esta fase, `perfil` y `legal`.
  - `exportData(profileId)` → `{ generatedAt, profile, preferences, acceptances, account: { email, loginMethods } }`. `account` sale de `AuthProvider` vía el `index` de `identidad`.
  - `deleteAccount({ profileId, authId, confirmation })`:
    - si `confirmation !== "ELIMINAR"`, devuelve 400;
    - si no, sigue el orden del spec §7.7:
      1. `deleteIdentity`; si falla, error y no se toca nada;
      2. en una transacción, anonimiza el perfil: `name` = «Usuario eliminado», `username` = `eliminado-<id>`, `city`, `bio` y `preferences` a sus valores vacíos, y `deleted_at` = `now()`;
      3. publica `AccountDeleted`.
    - Las aceptaciones se conservan como prueba legal, ligadas al id anonimizado.

- [ ] **Step 1: tests que fallan.**
  - El JSON exportado contiene `profile`, `preferences` y `acceptances`, y **no** contiene `accessToken`, `refreshToken` ni `password` (búsqueda en el texto serializado).
  - `deleteAccount` con `"eliminar"` → 400.
  - Con el proveedor en `outage` → 503, y el perfil sigue intacto.
  - Un borrado correcto → el perfil queda anonimizado, `GET /v1/perfil/{username}` da 404, entrar da `INVALID_CREDENTIALS` y se publica `AccountDeleted`.
  - Borrar dos veces con el mismo token de acceso → la segunda vez, 401: `requireProfile` rechaza el perfil borrado.
- [ ] **Step 2:** comprueba que fallan. **Step 3:** implementa. **Step 4:** todo en verde.
- [ ] **Step 5: commit:** `feat(perfil): descargar mis datos y eliminar la cuenta`.

### Task 10: App, sesión: almacenamiento, cliente autenticado y guard

**Files:**
- Create: `apps/mobile/src/lib/session.ts`, `apps/mobile/src/features/identidad/{SessionProvider.tsx,useSession.ts,index.ts}` y sus tests
- Modify: `apps/mobile/src/lib/api.ts`, `apps/mobile/app/_layout.tsx`, `apps/mobile/package.json` (las dependencias nuevas, con `npx expo install` para que las versiones casen con el SDK 58)

**Interfaces:**
- Consumes: `Session` y las rutas `identidad` del cliente tipado (tarea 3).
- Produces:
  - `sessionStore`: `{ load(): Promise<StoredSession | null>; save(s: StoredSession): Promise<void>; clear(): Promise<void> }`, sobre `expo-secure-store`, con la clave `session.v1`.
  - `getApiClient()` añade el `Bearer`. Ante un 401 de una ruta privada, llama **una sola vez** a `renovar`:
    - si funciona, guarda la sesión y reintenta;
    - si no, `clear()` y emite `signedOut`.
    - Varias peticiones simultáneas con 401 comparten una sola renovación (una promesa compartida).
  - `useSession()`: `{ status: "loading" | "signedOut" | "signedIn"; session; signIn(session); signOut() }`. `signOut` llama a `salir` sin bloquear y siempre limpia.

- [ ] **Step 1: tests que fallan** (jest con `expo-secure-store` mockeado y un `fetch` falso).
  - Un 401 seguido de una renovación correcta → una sola llamada a `renovar` y la petición original reintentada.
  - Dos 401 simultáneos → una sola renovación.
  - Una renovación que da 401 → `signedOut` y almacenamiento vacío (Foco de revisión 1).
  - Al arrancar con una sesión guardada → `signedIn` sin pasar por la red.
- [ ] **Step 2:** comprueba que fallan. **Step 3:** implementa. **Step 4:** `pnpm --filter @app/mobile test lint typecheck` y `pnpm boundaries`, todo en verde.
- [ ] **Step 5: commit:** `feat(mobile): sesión segura, cliente con renovación y guard`.

### Task 11: App, pantallas de acceso

Bocetos 24, 47, 48, 49, 88, 89 y 81. Los textos van en `es.json`, siguiendo los bocetos salvo que «enlace» pasa a «código».

**Files:**
- Create: `apps/mobile/app/(auth)/_layout.tsx`, `entrar.tsx`, `crear-cuenta.tsx`, `verificar.tsx`, `recuperar.tsx`, `nueva-clave.tsx` y `clave-cambiada.tsx`; `apps/mobile/app/auth/google.tsx` (la ruta de retorno); los componentes en `src/features/identidad/` con sus tests
- Modify: `apps/mobile/src/lib/i18n.ts` y sus traducciones, y `app/(tabs)/perfil.tsx`, que sin sesión muestra Entrar o crear cuenta

**Interfaces:**
- Consumes: `useSession` (tarea 10) y `EmailSchema`, `PasswordSchema` y `OtpCodeSchema` de `@app/contracts/schemas`.
- Produces: las pantallas, con formularios de `react-hook-form` y `zodResolver`.
  - **Entrar:** correo, contraseña, «¿Olvidaste tu contraseña?», Google, Apple desactivado con «Muy pronto», «Explorar sin cuenta» y el aviso de los términos con enlace.
  - **Crear cuenta:** nombre, correo, contraseña, la casilla de 18 años y la de los términos (las dos obligatorias) y la de novedades (opcional; se guarda en `preferences.notifications.newsByEmail` tras el alta).
  - **Verificar:** 6 casillas, botón de reenviar con cuenta atrás de 30 s, «Cambiar correo» (vuelve a Crear cuenta) y el texto «Caduca en 5 minutos».
  - **Recuperar** → **Nueva clave** (código, contraseña nueva y repetirla) → **Clave cambiada**.
  - **Google:**
    1. Pide `GET /v1/identidad/google/iniciar?returnTo=${Linking.createURL("auth/google")}` y guarda el `challenge` en memoria.
    2. `WebBrowser.openAuthSessionAsync(url, returnTo)`.
    3. La app recibe el verificador y llama a `canjear` con `{ verifier, challenge }`.
    4. Si `isNewUser`, muestra la aceptación de los términos y la de 18 años antes de seguir, y llama a `POST /v1/legal/aceptar`.

- [ ] **Step 1: tests que fallan** (React Native Testing Library).
  - Crear cuenta con `"corta1"` → se ve el error de la contraseña y no se llama a la API.
  - Sin la casilla de 18 años, el botón no envía.
  - En Verificar, con `INVALID_CODE` → se ve «Código incorrecto».
  - Con 429 → se ve «Demasiados intentos, espera unos minutos».
  - El reenvío está desactivado los primeros 30 s.
  - Un `GOOGLE_EMAIL_CONFLICT` → muestra el mensaje que pide entrar con contraseña y conectar Google desde los ajustes.
- [ ] **Step 2:** comprueba que fallan. **Step 3:** implementa. **Step 4:** todo en verde.
- [ ] **Step 5: commit:** `feat(mobile): entrar, crear cuenta, verificar y recuperar contraseña`.

### Task 12: App, perfil, primeros pasos, ajustes, datos y borrar cuenta

Bocetos 25, 26, 27, 28, 83, 84, 91–93, 108–113 y 123–126.

**Files:**
- Create: `apps/mobile/app/primeros-pasos.tsx`, `app/ajustes/{index,editar-perfil,correo-clave,cuentas,idioma,moneda,notificaciones,privacidad,legal,descargar-datos,eliminar-cuenta,cuenta-eliminada}.tsx` y `app/legal/[doc].tsx`; `src/features/perfil/…` con sus tests; los textos legales provisionales en `apps/mobile/src/features/perfil/legal/*.md` (marcados «Borrador, pendiente de revisión legal», como en el boceto 91)
- Modify: `app/(tabs)/perfil.tsx`, que con sesión muestra Mi perfil

**Interfaces:**
- Consumes: las rutas `perfil`, `legal` e `identidad` (`cambiar-clave`, `cuentas` y `salir`) y `PreferencesSchema`.
- Produces:
  - **Primeros pasos:** se muestra una sola vez tras el primer alta, si `onboarding_completed_at` es null. «Ahora no» también lo marca como hecho.
  - **Mi perfil:** inicial como avatar, nombre, `@usuario · ciudad`, «sobre ti», contadores a 0, «Editar perfil» y la entrada a Ajustes. Lo que es de fases futuras (panel del creador, planes comprados) no se muestra.
  - **Ajustes:** las secciones del boceto 27. «Cobros y datos fiscales» y «Centro de ayuda» no se muestran en esta fase. Cerrar sesión.
  - **Idioma:** cambia el idioma de i18next; si falta una traducción, cae al `es`.
  - **Descargar mis datos:** `GET /v1/perfil/yo/datos`, se guarda en un archivo con `expo-file-system` y se comparte con `expo-sharing`. El boceto 83 pasa a decir «Tus datos están listos».
  - **Eliminar mi cuenta:** el texto del boceto 92 se adapta a esta fase, sin planes ni saldos. La casilla «Entiendo…» y escribir ELIMINAR habilitan el botón. Tras el 204: `signOut` local y la pantalla «Tu cuenta se ha eliminado».

- [ ] **Step 1: tests que fallan.**
  - Eliminar con `"eliminar"` en minúsculas → el botón está desactivado.
  - Tras eliminar → el almacenamiento de sesión queda vacío.
  - Editar el perfil con un usuario cogido → se ve «Ese usuario ya existe».
  - Primeros pasos con «Ahora no» → `PATCH` con `onboardingCompleted: true` y no vuelve a salir.
  - Cambiar a `en` → los textos sin traducir se ven en español, no como claves.
- [ ] **Step 2:** comprueba que fallan. **Step 3:** implementa. **Step 4:** todo en verde.
- [ ] **Step 5: commit:** `feat(mobile): perfil, primeros pasos, ajustes, mis datos y eliminar cuenta`.

### Task 13: Despliegue, prueba en el iPhone y cierre de la fase

Esta tarea la hace el **controlador con el usuario**.

**Files:**
- Create: `apps/mobile/e2e/cuenta.yaml`. Es un flujo de Maestro que entra con un usuario de prueba de `staging`, ya verificado, y recorre Mi perfil y Ajustes. Su ejecución queda aplazada, como en la fase 0, porque no hay Android.
- Create: `docs/fases/fase-1-checklist.md` y `docs/fases/evidencias/fase-1/`
- Modify: `README.md` (variables y secretos nuevos) y `HANDOFF.md` (local, no se commitea)

- [ ] **Step 1: producción.** Habilita Neon Auth en la rama `production` (verificación opcional, Google con las claves compartidas) y añade como dominio de confianza `https://app-api-production.jerreramarcia.workers.dev`.
- [ ] **Step 2: cuentas de servicio y secretos.** En `staging` y `production`, crea una cuenta de servicio con una contraseña aleatoria y dale el rol `admin` (`neon neon-auth user set-role`). Dale al usuario un script de una línea que cargue, sin mostrar ningún valor, `AUTH_STATE_SECRET` (aleatorio, distinto por entorno), `AUTH_ADMIN_EMAIL` y `AUTH_ADMIN_PASSWORD` en los Workers de staging y producción, y las variables del CI de la tarea 5.
- [ ] **Step 3: PR y despliegue.** PR → CI verde → el usuario mergea → deploy de staging verde.
- [ ] **Step 4: iPhone con Expo Go contra staging.** Incluye entrar con Google con un correo que ya tiene cuenta con contraseña (ADR 0003, pendiente). El usuario graba cada flujo del spec §2: crear cuenta con su correo real, verificar, salir, entrar, recuperar la contraseña, Google, primeros pasos, perfil, cada ajuste, descargar los datos y eliminar la cuenta.
- [ ] **Step 5: comprobar en SQL** sobre la rama `staging`, tras eliminar: el perfil anonimizado y ninguna fila del usuario en `neon_auth.user`.
- [ ] **Step 6: producción y checklist.** Etiqueta `v0.2.0` (con el permiso del usuario) → deploy de producción verde. Completa la checklist con las evidencias, como en la fase 0. El usuario la aprueba al mergear.

---

## Autorrevisión

- **Cobertura del spec:**
  - §2 → tareas 4–12;
  - §3, el botón de Apple → tarea 11;
  - §4 → Restricciones y tareas 2, 5 y 9;
  - §7.1 → tarea 1;
  - §7.2 → tareas 5, 6 y 10;
  - §7.3 → tareas 6 y 11;
  - §7.4 → tareas 4, 7 y 8;
  - §7.5 → tareas 2 y 6;
  - §7.7 → tareas 6, 7, 9 y 1;
  - §8 → tarea 2;
  - §9 → tareas 5, 7, 9 y 13.
- **Tipos coherentes:** `AuthProvider`, `ProviderSession`, `AuthenticatedUser`, `ProfileIdResolver`, `AccountRegistered` y `AccountDeleted` se definen una vez, en las tareas 4, 6 y 7, y el resto los consume.
- **Dependencia crítica:** si la tarea 1 no pasa, el plan se detiene. Las tareas 5, 6 y 11 dependen de su ADR.
