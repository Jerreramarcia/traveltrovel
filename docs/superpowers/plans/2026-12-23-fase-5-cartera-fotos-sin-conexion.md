# Fase 5 · Cartera, fotos y sin conexión: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que un viaje en curso o próximo se vea entero sin red, con gastos y pagos editables sin red que se sincronizan al volver; que el grupo guarde sus reservas en una Cartera (compartidas o privadas, con su QR) y suba fotos a un álbum colocado por día y parada.

**Arquitectura:**
1. Una tarea de orden con pendientes de la fase 4.
2. El dominio de gastos (conversión, reparto y saldos) pasa a `@app/shared` para que la app calcule sin red con el mismo código que la API.
3. La API:
   - contratos nuevos;
   - puerto `FileStorage` con R2;
   - `gastos` gana ids del cliente, versiones y avisos de repetido;
   - módulos nuevos `cartera` y `medios`.
4. La app:
   - pestaña Cartera, reservas y QR;
   - reservas en Hoy;
   - Fotos;
   - caché persistida por cuenta con descarga por adelantado;
   - cola de cambios de gastos y pagos con «Cambios por revisar».

**Tecnología:**
- API: Hono y `@hono/zod-openapi` en Cloudflare Workers, Drizzle y Neon Postgres, R2 con binding.
- App: Expo SDK 58, Expo Router, TanStack Query con persistencia, `expo-sqlite` (kv-store), `expo-file-system`, `expo-image-picker`, `expo-image-manipulator`, `expo-camera` (`scanFromURLAsync`), `expo-brightness`, `expo-document-picker`, `@react-native-community/netinfo`, `react-native-svg`.

**Spec:** `docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md`. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 5, §10) y de `docs/superpowers/specs/2026-12-23-fase-4-gastos-design.md`.

## Restricciones globales

**Alcance** (spec §3)
- Fuera de esta fase:
  - editar sin red el viaje, las paradas, la Cartera o las fotos;
  - reenviar correos de reservas e importar reservas de PDF o fotos;
  - Google Fotos, iCloud y vídeos;
  - «Denunciar foto», «Quitar la ubicación exacta al publicar», el vídeo del plan;
  - mapas sin conexión, tiempo real y avisos nuevos.
- No se pintan piezas de otras fases que salen en los bocetos (el correo `viaje-…@traveltrovel.app` y «Copiar» de la Cartera, «Google Fotos» e «iCloud», «Denunciar foto»).

**Acceso** (spec §2.3 y §2.4)
- Roles en código: `organizer`, `traveler`, `spender`, `viewer`, `guest`.
- Reserva `group`: la leen todos los miembros activos; la crean, editan y borran `organizer` y `traveler`.
- Reserva `private`: solo la lee, edita y borra quien la creó (`owner_profile_id`), sea cual sea su rol activo. Para cualquier otra persona, **404 `NOT_FOUND`** en lista (no aparece), detalle, ficheros, editar y borrar.
- Fotos: las leen todos los miembros activos; suben `organizer`, `traveler` y `spender`; recolocan y borran quien la subió y el `organizer`.
- Quien no es miembro activo recibe `404 NOT_FOUND`. Un miembro sin permiso, `403 FORBIDDEN`.
- `gastos` no cambia sus reglas: escriben todos menos `viewer`.
- Toda decisión de acceso se toma en un caso de uso de la API. La app solo oculta.

**Ids y versiones** (spec §5 y §6.5)
- El cliente puede mandar el `id` (UUID v7) al crear gasto, pago, reserva, fichero de reserva y foto.
- Mismo `id`, mismo viaje, mismo autor y mismo contenido: devuelve el registro ya creado con el mismo código que la creación (201). Cualquier otro choque de `id`: **409 `ID_CONFLICT`** sin más detalle.
- Los gastos llevan `version` (entero, empieza en 1, +1 en cada edición). Editar y borrar aceptan `baseVersion` opcional:
  - sin `baseVersion`: gana el último, como hoy (compatibilidad con apps instaladas);
  - con `baseVersion` distinta de la actual: **409 `EXPENSE_CHANGED`** con `{ current: Expense }`;
  - sobre un gasto borrado: **410 `EXPENSE_DELETED`** con `{ deletedBy: { name } }`.

**Ficheros** (spec §5 y §6.4)
- R2 con binding `FILES`: bucket `traveltrovel-files-staging` en staging y `traveltrovel-files-production` en producción. En local, el R2 simulado de `wrangler dev`.
- Claves: `trips/<tripId>/bookings/<bookingId>/<fileId>`, `trips/<tripId>/photos/<photoId>` y `trips/<tripId>/photos/<photoId>-thumb`.
- Topes: foto grande hasta 1 MB (`PHOTO_MAX_BYTES = 1_048_576`), miniatura hasta 100 KB (`THUMB_MAX_BYTES = 102_400`), fichero de reserva hasta 10 MB (`BOOKING_FILE_MAX_BYTES = 10_485_760`), 5 ficheros por reserva (`BOOKING_MAX_FILES = 5`), 1.000 fotos por viaje (`TRIP_MAX_PHOTOS = 1000`). Pasarse da `413 FILE_TOO_LARGE`, `422 TOO_MANY_FILES` o `422 TOO_MANY_PHOTOS`.
- Tipos: reservas `image/jpeg`, `image/png` y `application/pdf`; fotos solo `image/jpeg`. Se comprueba la cabecera real del fichero (`FF D8 FF`, `89 50 4E 47`, `%PDF`); si no coincide, `415 UNSUPPORTED_FILE_TYPE`.
- **Una foto con un segmento APP1 `Exif` se rechaza con `422 PHOTO_HAS_METADATA`.** Las coordenadas nunca llegan al servidor.
- Los ficheros solo se sirven por la API con el permiso comprobado: `Cache-Control: private, max-age=31536000, immutable` y `ETag` igual al id. Nunca enlaces públicos de R2.
- Las subidas son `multipart/form-data`, con `bodyLimit` de Hono antes de leer el cuerpo.

**Fechas** (spec §2.3 y §2.4)
- Reservas: `startDate` y `endDate` `YYYY-MM-DD`, `startTime` y `endTime` `HH:mm`, locales tal como vienen en la reserva, sin zona. Mismos esquemas que las paradas (`DateSchema` y la hora de `viajes.ts`).
- Fotos: `takenAt` `YYYY-MM-DDTHH:mm` local de la cámara, sin zona, o `null`.
- Día del viaje de una fecha: `dayNumber = días entre startDate del viaje y la fecha + 1`, solo si cae entre `startDate` y `endDate`; si no, `null`.

**Sin conexión** (spec §2.5)
- Solo gastos y pagos se editan sin red.
- La caché, los ficheros guardados y la cola van bajo el `profileId`: claves `rq-cache.<profileId>.v1` y `outbox.<profileId>.v1` en `expo-sqlite/kv-store`, y la carpeta `files/<profileId>/` en `FileSystem.documentDirectory`.
- Descarga por adelantado: viajes no archivados con `endDate >= hoy` y `startDate <= hoy + 30 días`. Datos y ficheros de reservas con cualquier conexión; miniaturas de fotos solo con wifi.
- En los conflictos la app pregunta. Nunca resuelve a escondidas.

**Datos y pruebas** (como en la fase 4)
- Migraciones solo hacia delante, con `pnpm --filter @app/api db:generate`. Los esquemas `cartera` y `medios` se añaden a `schemaFilter` de `apps/api/drizzle.config.ts`.
- Contrato `/v1` con cambios solo compatibles. Después de registrar rutas: `pnpm contracts:generate`.
- `createDb` con `max: 1`: se autoriza y se piden datos externos antes de `withTransaction`; dentro, solo el repo de la transacción. R2 nunca dentro de una transacción: se escribe el fichero antes y se borra si la transacción falla; al borrar, primero la fila y luego el fichero.
- Cada flujo nuevo de la API tiene un caso en `apps/api/src/app.int.test.ts` (`createApp` con todos los repos Drizzle, `max: 1`, `FileStorage` en memoria).
- TDD. Al terminar cada tarea, en verde: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, `pnpm format:check`.
- Tests de integración solo contra un Postgres desechable de Docker:
  1. `docker run -d --rm --name tt-pg-<tarea> -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app -p 55432:5432 postgres:18`
  2. `db:migrate` con `DATABASE_URL=postgres://app:app@localhost:55432/app` y luego `test:int`.
  3. Parar el contenedor al acabar.

  Nunca contra el `.env.local` de la raíz (Neon staging). No se leen ni se imprimen `.env*` ni `.dev.vars`.
- Rate limits solo con `RATE_LIMIT_1/5/30`.

**App**
- Cada pantalla nueva, fiel a su boceto con piezas de `@app/ui`; se añade a `apps/mobile/comparar.json` y se comprueba con `pnpm --filter @app/mobile comparar`. La maqueta gana datos de reservas y fotos; `check:maqueta` en verde.
- Bocetos: Cartera (`Cartera`), Detalle de reserva (`ReservaDetalle`), Código QR (`QRReserva`), Fotos (`Fotos`), Elegir fotos (`ElegirFotos`), Visor (`VisorFoto`), Sin conexión (`SinConexion`).
- Textos en `apps/mobile/src/locales/es.json` (y `en.json` solo si el espacio de nombres ya existe allí).
- Zonas táctiles de al menos 44 px; `typography` y `fonts`; `minHeight`, nunca altura fija con texto.
- Para volver, `useGoBack(fallback)` o `router.dismissTo`; nunca `router.back()` a secas.
- Fronteras: una feature solo importa de otra su `index.ts`. `viajes` no importa `cartera`, `medios` ni `gastos`: lo que Hoy o Plan necesiten les llega como prop desde la ruta.
- Las pestañas del viaje leen el viaje con `useTripTabId()` y pasan `tabs` a `WithTrip`.
- Paquetes nuevos con `pnpm --filter @app/mobile exec expo install <paquete>` (versión de SDK 58); solo los que funcionan en Expo Go.

**Git**
- Rama `fase-5` desde `main`, con el diseño (`fase-5-diseno`) mergeado en ella.
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`. Identidad de la config local. Trailers de la sesión al final de cada mensaje.
- Crear recursos en Cloudflare (los buckets de R2) y etiquetar `v*` (producción): solo con el sí del usuario.

**Dos líneas en paralelo** (opcional): después de la tarea 3, la línea API (4–7) y la línea app (8–10) solo comparten los contratos. Las tareas 11–13 (sin conexión) necesitan la tarea 5.

## Foco de revisión

1. **Reintento de una creación tras un corte:** el mismo `POST` de gasto con el mismo `id` dos veces deja un solo gasto y las dos respuestas son 201 con el mismo cuerpo; con el mismo `id` y otro importe, `409 ID_CONFLICT`. Lo prueba la tarea 5.
2. **Foto con ubicación:** un JPEG con segmento APP1 `Exif` (con o sin GPS) da `422 PHOTO_HAS_METADATA` y no se guarda nada en R2 ni en la base de datos. Lo prueba la tarea 7. La app quita los metadatos antes (tarea 10).
3. **Reserva privada de otra persona:** no sale en la lista; detalle, fichero, editar y borrar dan 404, también para el organizador. Lo prueba la tarea 6.
4. **Arrancar sin red con otra cuenta en el móvil:** la caché y la cola de la cuenta anterior no se cargan ni se envían con la nueva sesión. Lo prueba la tarea 11.
5. **Cola que se junta:** crear, editar y borrar el mismo gasto sin red no envía nada; editar dos veces un gasto existente envía un solo `PUT` con la `baseVersion` de la primera edición. Lo prueba la tarea 12.

---

## Estructura de archivos

```
packages/shared/src/expenses/          # rates.ts (convert), shares.ts (buildShares), balances.ts (computeBalances, suggestTransfers), types.ts
packages/contracts/src/cartera.ts  medios.ts  (+ gastos.ts, errors.ts, index.ts)
apps/api/src/platform/file-storage.ts   r2-file-storage.ts   in-memory-file-storage.ts   upload.ts (multipart + firmas de fichero + EXIF)
apps/api/src/modules/cartera/
  domain/booking.ts
  application/booking-repository.ts  booking-repository.contract.ts  booking-use-cases.ts  booking-files.ts  trip-members.ts  cleanup.ts
  infrastructure/schema.ts  drizzle-booking-repository.ts  in-memory-booking-repository.ts
  http/routes.ts   index.ts
apps/api/src/modules/medios/
  domain/photo.ts
  application/photo-repository.ts  photo-repository.contract.ts  photo-use-cases.ts  trip-members.ts  cleanup.ts
  infrastructure/schema.ts  drizzle-photo-repository.ts  in-memory-photo-repository.ts
  http/routes.ts   index.ts
apps/mobile/src/features/cartera/      # api, hooks, pantallas, código QR
apps/mobile/src/features/medios/       # api, colocación, subida, pantallas
apps/mobile/src/features/sinconexion/  # persistencia, red, descarga por adelantado, ficheros por cuenta, aviso
apps/mobile/src/features/gastos/offline/  # cola, aplicar pendientes, saldos provisionales, revisar
apps/mobile/app/viajes/[tripId]/(pestanas)/cartera.tsx
apps/mobile/app/viajes/[tripId]/reserva/nueva.tsx  reserva/[bookingId]/index.tsx  editar.tsx  codigo.tsx
apps/mobile/app/viajes/[tripId]/fotos/index.tsx  elegir.tsx  [photoId].tsx
apps/mobile/app/viajes/[tripId]/cambios.tsx
```

---

### Task 1: Orden: pendientes de la fase 4

**Files:**
- Modify: `apps/api/src/modules/gastos/infrastructure/frankfurter-exchange-rates.ts` (+ test); `apps/api/src/modules/gastos/index.ts` o `http/routes.ts` (suscriptor); `drizzle-expense-repository.ts`, `in-memory-expense-repository.ts`, `application/expense-repository.ts` y su contrato; `packages/shared/src/money.ts` (+ test); `.github/workflows/ci.yml`; nuevo `.github/actions/setup/action.yml`.

**Interfaces:**
- Produces: `ExpenseRepository.deleteReceiptReads(profileId: string): Promise<void>`; acción compuesta `./.github/actions/setup` (checkout aparte, pnpm, Node 24, `pnpm install --frozen-lockfile`).

- [ ] **Step 1: tests que fallan:**
  - Frankfurter: un día pasado guardado sin `USD` se vuelve a pedir y se guarda completo; si `getRates` o `putRates` lanzan, la respuesta buena de Frankfurter se devuelve igual.
  - `AccountDeleted` borra las filas de `gastos.receipt_reads` de ese perfil (contrato del repo, memoria y Drizzle).
  - `parseAmount("0.500", "JPY")` y `parseAmount("007", "EUR")` dan `null`; `parseAmount("0,50", "EUR")` sigue dando `50`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. «Completo» es que el registro tenga todas las `CURRENCIES` salvo EUR. Regla de `parseAmount`: la parte entera, sin separadores de miles, no puede empezar por `0` salvo que sea exactamente `0`. Así `"0.500"` en JPY (sería `0500`) y `"007"` dan `null`, y `"12.000"` en JPY sigue dando 12000 y `"0,50"` en EUR, 50.
- [ ] **Step 4:** `ci.yml` usa la acción compuesta en sus cuatro trabajos; el CI de la PR sigue en verde con los mismos trabajos.
- [ ] **Step 5:** en verde (incluido `test:int` en Docker).
- [ ] **Step 6: commit:** `chore(fase-5): pendientes de la fase 4 y acción compuesta del CI`.

### Task 2: Dominio de gastos en `@app/shared`

**Files:**
- Create: `packages/shared/src/expenses/{types,rates,shares,balances,index}.ts` con sus tests (movidos de la API).
- Modify: `packages/shared/src/index.ts`; `apps/api/src/modules/gastos/domain/{rates,shares,balances,expense}.ts` pasan a reexportar o importar de `@app/shared`; borra los tests duplicados de la API.

**Interfaces:**
- Produces (desde `@app/shared`, mismas firmas que hoy en la API):
  - `convert(amountMinor: number, from: Currency, to: Currency, rate: string): number`, `crossRate(...)` y lo que hoy exporta `domain/rates.ts`;
  - `buildShares({ totalMinor, convertedMinor, split, order }): ExpenseShare[]`;
  - `computeBalances(expenses, settlements, participants): Map<string, number>` y `suggestTransfers(balances): Transfer[]`;
  - los tipos `ExpenseShare`, `SplitInput`, `Transfer` y las formas mínimas de gasto y pago que usan esas funciones (`BalanceExpense = { paidBy; converted: { amountMinor }; shares: { participantId; convertedMinor }[] }`, `BalanceSettlement = { from; to; amount: { amountMinor } }`).

- [ ] **Step 1:** mueve los tests de `balances`, `rates` y `shares` a `packages/shared` sin cambiar sus casos; comprueba que fallan por los imports.
- [ ] **Step 2:** mueve el código. Ninguna dependencia nueva en `@app/shared` (sin `hono`, sin `drizzle`).
- [ ] **Step 3:** la API compila y todos sus tests siguen en verde sin cambiar comportamiento.
- [ ] **Step 4: commit:** `refactor(shared): cálculo de conversión, reparto y saldos compartido con la app`.

### Task 3: Contratos de cartera, medios y los cambios de gastos

**Files:**
- Create: `packages/contracts/src/cartera.ts` y `medios.ts` (+ tests).
- Modify: `packages/contracts/src/gastos.ts`, `errors.ts`, `index.ts` (+ tests).

**Interfaces:**
- Produces:
  - **Errores nuevos:** `ID_CONFLICT` (409), `EXPENSE_CHANGED` (409), `EXPENSE_DELETED` (410), `FILE_TOO_LARGE` (413), `UNSUPPORTED_FILE_TYPE` (415), `TOO_MANY_FILES` (422), `TOO_MANY_PHOTOS` (422), `PHOTO_HAS_METADATA` (422).
  - **Gastos:**
    - `ExpenseSchema` gana `version: number`;
    - `ExpenseInputSchema` gana `id?: uuid`; `ExpenseUpdateInputSchema = ExpenseInputSchema.omit({ id }).extend({ baseVersion: int min 1 optional })`;
    - `DELETE /gastos/{expenseId}` acepta query `baseVersion` opcional;
    - respuestas 409 `ExpenseChangedSchema = { code: "EXPENSE_CHANGED", message, current: Expense }` y 410 `ExpenseDeletedSchema = { code: "EXPENSE_DELETED", message, deletedBy: { name: string } }`;
    - `ExpenseCreatedSchema = Expense & { possibleDuplicateOf: uuid[] }` (respuesta de crear);
    - `SettlementInputSchema` gana `id?: uuid` y `recordedAt?: iso datetime`; `SettlementSchema` gana `recordedAt`; la respuesta de registrar pago gana `possibleDuplicateOf: uuid[]`;
    - `GET /v1/viajes/{tripId}/tipos` → `TripRatesSchema = { currency: Currency, date: "YYYY-MM-DD", rates: Record<Currency, string> }` (moneda del viaje por unidad mayor de cada divisa, 12 decimales).
  - **Cartera** (`/v1/viajes/{tripId}/reservas`):
    - `BOOKING_KINDS = ["flight","lodging","transport","activity","other"]`, `BOOKING_VISIBILITIES = ["group","private"]`, `BOOKING_CODE_FORMATS = ["qr","aztec","pdf417","other"]`;
    - `BookingInputSchema = { id?: uuid, kind, title: 1..80 trim, startDate, startTime: HH:mm | null, endDate: date | null (>= startDate), endTime: HH:mm | null, locator: ≤40 | null, notes: ≤500 | null, price: PositiveMoney | null, code: { text: 1..2000, format } | null, visibility }`;
    - `BookingSchema = BookingInput sin id? + { id, tripId, files: { id, contentType, size, position }[], createdBy: { name } | null, mine: boolean, updatedAt }`;
    - rutas: `GET` (lista `{ bookings: Booking[] }`), `POST` (201 `Booking`), `GET /{bookingId}`, `PUT /{bookingId}` (`BookingInput` sin `id`), `DELETE /{bookingId}` (204), `POST /{bookingId}/ficheros` (multipart: `id` uuid opcional, `file`; 201 `Booking`), `GET /{bookingId}/ficheros/{fileId}` (el fichero), `DELETE /{bookingId}/ficheros/{fileId}` (204).
  - **Medios** (`/v1/viajes/{tripId}/fotos`):
    - `PhotoSchema = { id, tripId, dayNumber: int | null, stopId: uuid | null, takenAt: "YYYY-MM-DDTHH:mm" | null, width, height, uploadedBy: { name } | null, mine: boolean, createdAt }`;
    - rutas: `GET` (query `cursor?`, `limit` 1..200 por defecto 100; `{ photos, nextCursor }` ordenado por `takenAt` nulos al final y luego `id`), `POST` (multipart: `id`, `takenAt?`, `dayNumber?`, `stopId?`, `width`, `height`, `image`, `thumb`; 201 `Photo`), `GET /{photoId}/imagen`, `GET /{photoId}/miniatura`, `PATCH /{photoId}` (`{ dayNumber, stopId }`), `DELETE /{photoId}` (204).
  - Constantes de topes de las Restricciones globales exportadas desde `@app/contracts`.

- [ ] **Step 1: tests de esquema que fallan:** `endDate` antes de `startDate` se rechaza; `startTime: "25:00"` se rechaza; `code.text` vacío se rechaza; `ExpenseUpdateInput` sin `baseVersion` es válido; `TripRates` con una divisa fuera de `CURRENCIES` se rechaza; las rutas nuevas documentan 404, 409 y 413/415/422 donde toca.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3: commit:** `feat(contracts): cartera, fotos, ids del cliente y versiones de gastos`.

### Task 4: `FileStorage` con R2 y subidas

**Files:**
- Create: `apps/api/src/platform/file-storage.ts`, `r2-file-storage.ts`, `in-memory-file-storage.ts`, `upload.ts` (+ tests).
- Modify: `apps/api/wrangler.jsonc` (binding `FILES` en staging y producción, y en local), `apps/api/src/main.ts` (adaptador R2 desde `env.FILES`), `apps/api/src/app.ts` (`AppDeps.fileStorage`), `apps/api/src/test-support.ts`.

**Interfaces:**
- Produces:
  - `FileStorage { put(key: string, body: ArrayBuffer, meta: { contentType: string; size: number }): Promise<void>; get(key: string): Promise<{ body: ReadableStream; contentType: string; size: number } | null>; delete(key: string): Promise<void>; deletePrefix(prefix: string): Promise<void> }`;
  - `R2FileStorage(bucket: R2Bucket)` (`deletePrefix` lista por páginas de 1.000 y borra en lote);
  - `InMemoryFileStorage` con `keys(): string[]` para tests;
  - `detectFileType(bytes: Uint8Array): "image/jpeg" | "image/png" | "application/pdf" | null`;
  - `jpegHasExif(bytes: Uint8Array): boolean` (recorre los segmentos hasta `SOS`; `true` si hay un APP1 que empieza por `Exif\0\0`);
  - `readUpload(c, { field, maxBytes, types }): Promise<{ bytes: ArrayBuffer; contentType }>` que lanza `FILE_TOO_LARGE` o `UNSUPPORTED_FILE_TYPE`.

- [ ] **Step 1: tests que fallan:** `deletePrefix("trips/a/")` borra `trips/a/x` y `trips/a/b/y` pero no `trips/ab/z`; `detectFileType` reconoce las tres firmas y da `null` para un GIF; `jpegHasExif` es `true` para un JPEG de prueba con APP1 `Exif` y `false` para uno sin él (fixtures generadas en el test, bytes a mano); `readUpload` con 1 byte más del tope da `FILE_TOO_LARGE`.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3: buckets (con el sí del usuario):** el controlador pide permiso y crea `traveltrovel-files-staging` y `traveltrovel-files-production` con `pnpm --filter @app/api exec wrangler r2 bucket create <nombre>`. Sin el sí, la tarea sigue y el despliegue espera.
- [ ] **Step 4: commit:** `feat(api): almacenamiento de ficheros en R2`.

### Task 5: `gastos`: ids del cliente, versiones, repetidos y tipos para el móvil

**Files:**
- Modify: `apps/api/src/modules/gastos/` (`domain/expense.ts`, `application/expense-use-cases.ts`, `settlement-use-cases.ts`, `expense-repository.ts` y contrato, `trip-participants.ts`, `infrastructure/schema.ts`, ambos repos, `http/routes.ts`), migración nueva, `apps/api/src/app.ts` (`tripInfo` gana `timeZone`), `apps/api/src/app.int.test.ts`.

**Interfaces:**
- Consumes: contratos de la tarea 3.
- Produces:
  - columnas `expenses.version` (int, default 1) y `settlements.recorded_at` (timestamptz, default `created_at` en las filas existentes); tabla `gastos.expense_tombstones (id pk, trip_id, deleted_by_profile_id null, deleted_at)`;
  - `createExpense` acepta `id`; `updateExpense(..., baseVersion?)` y `deleteExpense(..., baseVersion?)`; `recordSettlement` acepta `id` y `recordedAt`; deshacer un pago que ya no existe da 204 (idempotente);
  - `findPossibleDuplicates(expense)`: gastos del viaje con otro `id`, mismo `paidBy`, mismo `amount` (minor y divisa) y el mismo día local de `spentAt` en la `timeZone` del viaje; pagos: mismo `from`, `to`, importe y `|recordedAt − otro.recordedAt| < 24 h`;
  - `GET /tipos`: tipos de `latest` cruzados a la moneda del viaje con las funciones de `@app/shared`.

- [ ] **Step 1: tests que fallan** (casos de uso y rutas; uno de cada en `app.int.test.ts`):
  - el caso 1 del Foco de revisión (mismo id dos veces y mismo id con otro importe);
  - un id que existe en otro viaje da `409 ID_CONFLICT` sin datos del otro gasto;
  - `PUT` con `baseVersion` 1 sobre la versión 2 da 409 con `current.version === 2`; sin `baseVersion` guarda y sube a 3;
  - `PUT` o `DELETE` sobre un gasto borrado da 410 con `deletedBy.name`; un id que nunca existió, 404;
  - `DELETE` con `baseVersion` vieja da 409;
  - crear un gasto igual a otro del mismo día y pagador devuelve su id en `possibleDuplicateOf`; otro día, vacío;
  - registrar un pago repetido en 24 h lo marca; deshacer dos veces da 204 las dos;
  - `GET /tipos` de un viaje en EUR devuelve `rates.JPY` con 12 decimales; un `viewer` puede leerlo.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración. El borrado escribe la lápida en la misma transacción. «Mismo contenido» compara el `ExpenseInput` normalizado (sin `id`) con el guardado.
- [ ] **Step 4:** en verde, `test:int`, `pnpm contracts:generate` sin diferencias pendientes.
- [ ] **Step 5: commit:** `feat(gastos): ids del cliente, versiones, repetidos y tipos para el móvil`.

### Task 6: `cartera`: reservas y sus ficheros

**Files:**
- Create: `apps/api/src/modules/cartera/**` (ver Estructura), migración nueva, tests.
- Modify: `apps/api/drizzle.config.ts`, `apps/api/src/app.ts` (composición; `deleteTrip` de `grupo` también borra los datos de cartera), `apps/api/src/app.int.test.ts`.

**Interfaces:**
- Consumes: `FileStorage` y `readUpload` (tarea 4), contratos (tarea 3).
- Produces:
  - tablas `cartera.bookings` (spec §6.2; sin `version`, porque las reservas no se editan sin red) y `cartera.booking_files (id, booking_id fk cascade, storage_key, content_type, size, position)`, índice `(trip_id, start_date)`;
  - puerto `TripMembers { roleOf(tripId, profileId): Promise<Role | null>; isActiveMember(...) }`, compuesto en `app.ts` con `membership`, como `TripParticipants` en `gastos` (no importa `grupo` ni `viajes`);
  - `CarteraCleanup { deleteTripData(tripId): Promise<void> }` (filas y prefijo `trips/<tripId>/bookings/`);
  - suscriptores: `viajes.TripDeleted` → `deleteTripData`; `identidad.AccountDeleted` → borra reservas privadas de ese perfil (y sus ficheros) y pone `created_by = null` en las del grupo; `grupo.MemberLeft` → borra las reservas privadas de `actorProfileId` en ese viaje;
  - sección `cartera` en `dataExport` (las reservas que la persona creó, sin ficheros).

- [ ] **Step 1: tests que fallan** (casos de uso con memoria; rutas; `app.int.test.ts`):
  - el caso 3 del Foco de revisión;
  - `viewer` y `spender` crean una reserva privada (201) pero no una del grupo (403); `traveler` edita una del grupo de otra persona;
  - subir un PDF de 10 MB + 1 byte da 413; un GIF, 415; el sexto fichero, 422 `TOO_MANY_FILES`;
  - subir y descargar un fichero devuelve los mismos bytes con `Content-Type` y `ETag`;
  - borrar la reserva borra sus ficheros de `FileStorage`; borrar el viaje borra el prefijo;
  - `MemberLeft` borra las privadas de quien sale y deja las del grupo;
  - mismo `id` y contenido dos veces: una sola reserva.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(cartera): reservas compartidas y privadas con ficheros`.

### Task 7: `medios`: fotos del viaje

**Files:**
- Create: `apps/api/src/modules/medios/**`, migración nueva, tests.
- Modify: `apps/api/drizzle.config.ts`, `apps/api/src/app.ts` (composición y `deleteTrip`), `apps/api/src/app.int.test.ts`.

**Interfaces:**
- Consumes: tareas 3 y 4.
- Produces:
  - tabla `medios.photos` (spec §6.3), índice `(trip_id, taken_at)`;
  - suscriptores: `TripDeleted` → filas y prefijo `trips/<tripId>/photos/`; `AccountDeleted` → `uploaded_by = null` (la app pinta «Foto de alguien que ya no está»);
  - sección `medios` en `dataExport` (lista de fotos subidas, sin imágenes);
  - una `stopId` que ya no está en el viaje no se valida al leer: la app la trata como «sin parada». Al subir o recolocar, `stopId` debe ser una parada del viaje y `dayNumber` estar entre 1 y la duración del viaje; si no, `400 INVALID_REQUEST`.

- [ ] **Step 1: tests que fallan:**
  - el caso 2 del Foco de revisión;
  - `viewer` no sube (403); `spender` sí; borrar una foto ajena da 403 a un `traveler` y 204 al organizador;
  - imagen de 1 MB + 1 byte o miniatura de 100 KB + 1 byte, 413; un PNG como foto, 415;
  - la foto 1.001 del viaje da `422 TOO_MANY_PHOTOS`;
  - la lista pagina con `limit=2` y `nextCursor`, y ordena las sin `takenAt` al final;
  - `PATCH` con una `stopId` de otro viaje da 400;
  - `AccountDeleted` deja la foto con `uploadedBy: null`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(medios): fotos del viaje en R2`.

### Task 8: App: pestaña Cartera, reservas y código

**Files:**
- Create: `apps/mobile/src/features/cartera/**` (api, hooks, `WalletScreen`, `BookingDetailScreen`, `BookingFormScreen`, `BookingCodeScreen`, `readCode.ts`, tests); rutas `app/viajes/[tripId]/(pestanas)/cartera.tsx`, `reserva/nueva.tsx`, `reserva/[bookingId]/index.tsx`, `editar.tsx`, `codigo.tsx`.
- Modify: `app/viajes/[tripId]/(pestanas)/_layout.tsx` (cuarta pestaña, icono de cartera), `apps/mobile/comparar.json`, maqueta, `es.json`, `package.json` (`expo-camera`, `expo-brightness`, `expo-document-picker`, librería de QR sobre `react-native-svg`).

**Interfaces:**
- Consumes: contratos (tarea 3); en la maqueta, datos falsos.
- Produces: `useBookings(tripId)`, `bookingsKey(tripId) = ["cartera", tripId]`, `bookingFileUri(tripId, bookingId, fileId)`; `readCodeFromImage(uri): Promise<{ text; format } | null>` (envuelve `scanFromURLAsync` con `qr`, `aztec` y `pdf417`); `TodayBookings` (componente para Hoy, tarea 9) exportado en `index.ts`.

- [ ] **Step 1: tests que fallan:**
  - la barra tiene cuatro pestañas en orden Plan · Hoy · Cartera · Gastos y Cartera recibe el `tripId` (amplía `trip-tabs.test.tsx`);
  - la lista agrupa por `startDate` y una de alojamiento sale una vez con «14–17 oct»;
  - el formulario no deja guardar sin título y, con «Solo para mí», manda `visibility: "private"`; un `viewer` solo ve la opción privada;
  - al adjuntar una imagen con QR legible se rellena el código; si no se lee, se guarda sin código;
  - en Código, un QR se dibuja (no la imagen); un `pdf417` enseña la imagen adjunta; el brillo se sube al entrar y se restaura al salir (mock de `expo-brightness`);
  - en el detalle, una reserva de otra persona del grupo no tiene «Editar» para un `spender`.
- [ ] **Step 2:** comprueba que fallan; implementa fiel a `Cartera`, `ReservaDetalle` y `QRReserva`; en verde; `comparar` y `check:maqueta`.
- [ ] **Step 3: commit:** `feat(mobile): cartera de reservas con código`.

### Task 9: App: reservas en Hoy

**Files:**
- Modify: `app/viajes/[tripId]/(pestanas)/hoy.tsx` (pasa `<TodayBookings />` como prop), `src/features/viajes/TodayScreen.tsx` (acepta `extra?: ReactNode` debajo de las paradas), `src/features/cartera/TodayBookings.tsx` (+ tests).

**Interfaces:**
- Consumes: `useBookings` y `TodayBookings` (tarea 8).
- Produces: `bookingsOnDay(bookings, date: string): { booking; night?: { n: number; of: number } }[]`.

- [ ] **Step 1: tests que fallan:** `bookingsOnDay` con un alojamiento del 14 al 17 da, el 15, «Noche 2 de 3»; el 17 (día de salida) no sale; un vuelo sale solo en su `startDate`; `TodayScreen` sin `extra` se ve como antes.
- [ ] **Step 2:** implementa; en verde.
- [ ] **Step 3: commit:** `feat(mobile): reservas del día en Hoy`.

### Task 10: App: fotos

**Files:**
- Create: `apps/mobile/src/features/medios/**` (`placePhoto.ts`, `preparePhoto.ts`, api, hooks, `PhotosScreen`, `PickPhotosScreen`, `PhotoViewerScreen`, tests); rutas `fotos/index.tsx`, `fotos/elegir.tsx`, `fotos/[photoId].tsx`.
- Modify: `app/viajes/[tripId]/(pestanas)/index.tsx` (entrada a Fotos como prop de `ItineraryScreen`), `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Produces:
  - `placePhoto({ takenAt, coords }, trip: { startDate; endDate }, stops: { id; dayNumber; lat; lng }[]): { dayNumber: number | null; stopId: string | null }` (parada del mismo día más cercana a menos de 1.000 m por haversine; sin fecha o fuera del viaje, `{ null, null }`);
  - `preparePhoto(asset): Promise<{ image: { uri; width; height }; thumb: { uri } }>` con `expo-image-manipulator` (lado mayor 2048 y 400, JPEG 0,8; si la grande pasa de 1 MB, repite con 0,6) — recodificar quita los metadatos;
  - `usePhotos(tripId)` paginado, `photosKey(tripId) = ["fotos", tripId]`.

- [ ] **Step 1: tests que fallan:**
  - `placePhoto`: una foto del 15 a 300 m de una parada del día 2 da esa parada; a 1.200 m, `stopId: null` con día 2; del 13 (antes del viaje), todo `null`; sin `takenAt`, todo `null`;
  - `takenAt` se saca del EXIF `DateTimeOriginal` (`"2026:10:15 09:30:00"` → `"2026-10-15T09:30"`); las coordenadas nunca entran en el cuerpo de la subida (test sobre el `FormData` construido);
  - Fotos agrupa por día con su parada principal (la que más fotos tiene) y cuenta «Sin ubicación»; «Colocar» ofrece todos los días del viaje;
  - el visor pinta «3 / 14», día, parada y «Foto de Marta»; con `uploadedBy: null`, «Foto de alguien que ya no está»; «Borrar» solo para quien la subió y el organizador;
  - un `viewer` no ve «Añadir fotos».
- [ ] **Step 2:** implementa fiel a `Fotos`, `ElegirFotos` y `VisorFoto`, sin «Google Fotos», «iCloud» ni «Denunciar foto»; en verde; `comparar` y `check:maqueta`.
- [ ] **Step 3: commit:** `feat(mobile): fotos del viaje colocadas por día y parada`.

### Task 11: App: caché persistida por cuenta, descarga por adelantado y aviso sin red

**Files:**
- Create: `apps/mobile/src/features/sinconexion/**` (`network.ts`, `persistence.ts`, `prefetch.ts`, `fileCache.ts`, `OfflineBanner.tsx`, `OfflineProvider.tsx`, tests).
- Modify: la raíz de la app donde vive el `QueryClientProvider` (pasa a `PersistQueryClientProvider`), `TripsCacheReset`/`ExpensesCacheReset` (al cambiar de cuenta también cambian de almacén), las pantallas de Cartera y Fotos (ficheros desde `fileCache`), los botones que necesitan red (desactivados con el motivo), `package.json` (`expo-sqlite`, `@react-native-community/netinfo`, `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister` en la misma versión que `@tanstack/react-query`).

**Interfaces:**
- Produces:
  - `useIsOnline(): boolean` (NetInfo `isConnected && isInternetReachable !== false`) y `useIsWifi(): boolean`;
  - `createPersister(profileId)` sobre `expo-sqlite/kv-store` con la clave `rq-cache.<profileId>.v1`, `maxAge` 30 días, `buster` con la versión de la app; solo se persisten las consultas de `["viajes"]`, `["grupo"]`, `["gastos"]`, `["cartera"]` y `["fotos"]` con éxito;
  - `prefetchOfflineTrips(queryClient, { wifi }): Promise<void>` (lista de viajes; por cada viaje del criterio de las Restricciones: viaje, paradas, viajeros, reservas y sus ficheros, lista de gastos, saldos, tipos; miniaturas solo con `wifi`), al abrir la app y al pasar a con red;
  - `fileCache.get(profileId, key, download)` y `fileCache.clear(profileId)`, `fileCache.clearTrip(profileId, tripId)`;
  - al cerrar sesión, `clearAccountData(profileId)` (caché, ficheros y, tras el aviso de la tarea 12, la cola);
  - si al recargar la lista de viajes falta un viaje que estaba guardado, se borran su caché y sus ficheros.

- [ ] **Step 1: tests que fallan:**
  - el caso 4 del Foco de revisión;
  - con la red cortada (NetInfo falso) y la caché restaurada, Plan, Hoy, Cartera, Gastos y Saldos de un viaje guardado pintan datos y el aviso «Sin conexión. Te enseñamos lo que tienes guardado en el móvil.»;
  - `prefetchOfflineTrips` no baja un viaje archivado, uno que acabó ayer ni uno que empieza en 31 días; sin wifi no baja miniaturas pero sí los ficheros de reservas;
  - un fichero de reserva que no se pudo bajar pinta «Fichero no disponible sin conexión»;
  - sin red, «Añadir parada», «Editar viaje», «Añadir reserva», «Añadir fotos» e «Invitar» están desactivados con su motivo.
- [ ] **Step 2:** implementa fiel a `SinConexion`; en verde.
- [ ] **Step 3: commit:** `feat(mobile): viajes guardados en el móvil por cuenta`.

### Task 12: App: cola de gastos y pagos, y saldos provisionales

**Files:**
- Create: `apps/mobile/src/features/gastos/offline/{outbox,applyPending,localSummary,syncOutbox}.ts` (+ tests).
- Modify: los hooks de crear, editar y borrar gasto y de registrar y deshacer pago (`useExpenses.ts` y los de pagos), `ExpenseFormScreen`, `ExpensesScreen`, `BalancesScreen` (marca «Provisional · N cambios sin enviar»), la pantalla de cerrar sesión (aviso), `es.json`.

**Interfaces:**
- Consumes: `@app/shared` (tarea 2), contratos y rutas de la tarea 5, `useIsOnline` y el almacén por cuenta (tarea 11).
- Produces:
  - `OutboxEntry = { seq: number; tripId: string; kind: "createExpense" | "updateExpense" | "deleteExpense" | "recordSettlement" | "undoSettlement"; targetId: string; payload?: unknown; baseVersion?: number; queuedAt: string; status: "pending" | "sending" | "review"; review?: Review }`;
  - `Review = { reason: "duplicate"; otherIds: string[] } | { reason: "changed"; current: Expense } | { reason: "deleted"; deletedBy: string } | { reason: "rejected"; status: number; code: string }`;
  - `enqueue(profileId, entry)` con las reglas de junta: crear + editar = crear con el último contenido; crear + borrar = nada; editar + editar = un editar con la `baseVersion` de la primera; editar + borrar = borrar con esa `baseVersion`; registrar + deshacer el mismo pago = nada;
  - `syncOutbox(profileId)`: envía en orden de `seq`, uno a uno; un fallo de red (estado 0) para y deja el resto; 2xx quita la entrada (o la pasa a `review` `duplicate` si `possibleDuplicateOf` no está vacío); 409 `EXPENSE_CHANGED` → `changed`; 410 → `deleted`; 403, 404, 409 `ID_CONFLICT` y 4xx de validación → `rejected`; se lanza al pasar a con red y al volver la app a primer plano;
  - online, las mutaciones mandan `id` y `baseVersion` y tratan las mismas respuestas; sin red (o con estado 0), van a la cola;
  - `applyPending(expenses, settlements, entries, ctx)` aplica la cola a la lista guardada (gasto nuevo con `buildShares` y `convert` usando los tipos guardados, marcado `provisional`); `localSummary` y `localBalances` recalculan resumen y saldos con `computeBalances` y `suggestTransfers`.

- [ ] **Step 1: tests que fallan:**
  - el caso 5 del Foco de revisión y el resto de reglas de junta;
  - la cola sobrevive a recrear el almacén (persistida) y es por cuenta;
  - `syncOutbox` con red que cae en la segunda entrada deja la segunda y la tercera pendientes y en orden;
  - un gasto de 22.222 JPY sin red con tipo guardado `0.005785697755` y dos personas da partes de 6429 y 6428 céntimos, saldos que suman 0 y la marca provisional; con `chargedMinor` 12.000 usa ese importe;
  - Saldos sin red con dos cambios pendientes pinta «Provisional · 2 cambios sin enviar»;
  - cerrar sesión con cambios pendientes avisa y, al confirmar, borra la cola.
- [ ] **Step 2:** implementa; en verde.
- [ ] **Step 3: commit:** `feat(mobile): gastos y pagos sin conexión con saldos provisionales`.

### Task 13: App: «Cambios por revisar»

**Files:**
- Create: `apps/mobile/src/features/gastos/offline/ReviewChangesScreen.tsx` (+ test), ruta `app/viajes/[tripId]/cambios.tsx`.
- Modify: `ExpensesScreen` (fila «Cambios por revisar · N» cuando hay entradas en `review` de ese viaje), `es.json`.

**Interfaces:**
- Consumes: `OutboxEntry` y `Review` (tarea 12).
- Produces: acciones por motivo (spec §2.5):
  - `duplicate`: «Ana ya apuntó Cena, 45 €. ¿Es el mismo?» → «Borrar el mío» (borra el gasto o pago recién creado) o «Son distintos» (quita la entrada);
  - `changed`: las dos versiones → «Quedarme la mía» (reenvía con `baseVersion = current.version`) o «Quedarme la suya» (descarta);
  - `deleted`: «Ana lo borró» → «Volver a crearlo con tus cambios» (crear con id nuevo) o «Descartar»;
  - borrar sobre editado (`changed` de un `deleteExpense`): «Borrarlo igualmente» (reenvía con la versión actual) o «Mantenerlo»;
  - `rejected`: el motivo en texto («Ya no puedes editar gastos en este viaje», «El viaje ya no existe») y solo «Descartar».

- [ ] **Step 1: tests que fallan:** una prueba por motivo que pulsa cada acción y comprueba la llamada a la API o el descarte, y que la fila de Gastos desaparece cuando no queda nada por revisar.
- [ ] **Step 2:** implementa; en verde.
- [ ] **Step 3: commit:** `feat(mobile): revisar los cambios hechos sin conexión`.

### Task 14: Maestro, checklist, despliegue a staging, prueba y cierre (con el usuario)

**Files:**
- Create: `apps/mobile/e2e/cartera.yaml`, `fotos.yaml`; `docs/fases/fase-5-checklist.md`.
- Modify: `apps/mobile/e2e/viajes.yaml` (cuatro pestañas); `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 5 y §10 según el §8 del diseño).

- [ ] **Step 1:** flujos de Maestro (sin ejecutar; `lint:maestro` en verde) y cambios al spec de arquitectura.
- [ ] **Step 2:** checklist con los 11 criterios del spec §7, su evidencia (fichero de test o prueba en el móvil), los Rulings de la ejecución y los pendientes.
- [ ] **Step 3:** PR de `fase-5` a `main`; CI en verde. **El usuario mergea.**
- [ ] **Step 4:** tras el despliegue automático a staging (con los buckets creados en la tarea 4): prueba de humo `GET /v1/sistema/estado`, subir y bajar un fichero de reserva y una foto con una cuenta de prueba, y comprobar en R2 que la foto no tiene EXIF.
- [ ] **Step 5:** prueba en el móvil con el usuario por túnel: criterios 2–10, incluido el modo avión con la app cerrada y, con dos personas, el gasto repetido y la edición en conflicto.
- [ ] **Step 6:** con el sí del usuario, etiqueta `v0.6.0` y prueba de humo de producción (API `/v1/sistema/estado`, web `/health`).

---

## Autorrevisión

1. **Cobertura del spec:** §2.1 → T1; §2.2 → T8; §2.3 → T6, T8, T9; §2.4 → T7, T10; §2.5 → T2, T5, T11, T12, T13; §5 topes y R2 → T3, T4; §6.2–§6.6 → T4–T13; §7 criterios → T14 (checklist) con evidencia en cada tarea; §8 → T14.
2. **Tipos:** `FileStorage` (T4) lo usan T6 y T7; `OutboxEntry`/`Review` (T12) los usa T13; `useBookings`/`TodayBookings` (T8) los usa T9; `useIsOnline` y el almacén por cuenta (T11) los usa T12.
3. **Foco de revisión:** cada línea tiene su test en T5, T7, T6, T11 y T12.
