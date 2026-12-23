# Fase 4 · Gastos: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que el grupo apunte los gastos del viaje, los reparta (también con personas sin cuenta y en varias divisas), vea quién debe a quién, registre los pagos y pueda escanear un ticket.

**Arquitectura:**
1. Dos tareas de orden: deuda de la fase 3 y CI en paralelo con caché.
2. Una prueba de proveedores (Frankfurter desde un Worker y lectura de tickets con Workers AI) que decide si el escaneo entra.
3. La API:
   - divisas ampliadas en `@app/shared` y contratos;
   - moneda del viaje en `viajes`;
   - rol «Solo gastos» y unir fichas sin cuenta en `grupo`;
   - un módulo nuevo `gastos`, con el reparto de cada gasto calculado al guardar y los saldos calculados en cada lectura por funciones puras, y los puertos `ExchangeRates` y `ReceiptOcr`;
   - avisos nuevos en `notificaciones`.
4. La app:
   - barra propia del viaje (Plan · Hoy · Gastos);
   - feature `gastos`;
   - moneda del viaje;
   - unir fichas sin cuenta y el rol nuevo.

**Tecnología:**
- API: Hono y `@hono/zod-openapi` en Cloudflare Workers, con Drizzle y Neon Postgres, y el binding de Workers AI.
- App: Expo SDK 58, Expo Router, TanStack Query, `expo-image-picker` y `expo-image-manipulator`.

**Spec:** `docs/superpowers/specs/2026-12-23-fase-4-gastos-design.md`. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7.4, §7.9 y §9, fila 4) y de `docs/superpowers/specs/2026-12-22-fase-3-grupo-design.md`.

## Restricciones globales

**Alcance** (spec §3)
- Fuera de esta fase:
  - presupuesto;
  - «el plan estimaba»;
  - foto del ticket guardada;
  - enlace de resumen para personas sin cuenta;
  - Cartera;
  - repartos por porcentajes o partes;
  - mover dinero;
  - gastos sin conexión.
- No se pintan piezas de otras fases que salen en los bocetos.

**Acceso** (spec §2.7 y §2.10)
- Roles en código: `organizer`, `traveler`, `spender` («Solo gastos»), `viewer` y `guest` (persona sin cuenta).
- `viajes`: `spender` solo lee.
- `gastos`:
  - escriben `organizer`, `traveler` y `spender`: crear, editar o eliminar cualquier gasto, registrar o deshacer cualquier pago, recordar y exportar;
  - `viewer` solo lee.
- Invitar, archivar, eliminar el viaje y gestionar personas sin cuenta siguen siendo solo del organizador.
- Quien no es miembro activo recibe `404 NOT_FOUND`. Un miembro sin permiso recibe `403 FORBIDDEN`.
- Toda decisión de acceso se toma en un caso de uso de la API. La app solo oculta.

**Dinero** (spec §2.4, §2.8 y §6.4)
- Siempre en enteros de unidades menores (`amountMinor`). Nunca `number` con decimales para importes, ni `parseFloat` sobre dinero.
- Divisas: las 31 del BCE.
  - Unidades menores: `JPY`, `KRW` e `ISK` 0; el resto 2.
  - `CURRENCIES = ["EUR","USD","GBP","JPY","AUD","BGN","BRL","CAD","CHF","CNY","CZK","DKK","HKD","HUF","IDR","ILS","INR","ISK","KRW","MXN","MYR","NOK","NZD","PHP","PLN","RON","SEK","SGD","THB","TRY","ZAR"]`.
  - Las cuatro primeras van en ese orden para no cambiar el orden de lo que ya existe.
  - Si la tarea 3 ve que Frankfurter publica una lista distinta, gana la de Frankfurter y se apunta como Ruling.
- El tipo es un decimal en texto con 12 decimales, redondeado mitad hacia arriba. Es la moneda del viaje por unidad mayor de la del gasto.
- Cada conversión redondea mitad hacia arriba a la unidad menor de destino.
- Los céntimos sobrantes de un reparto van a los primeros de la lista (`position` ascendente).
- La suma de balances de un viaje es siempre 0 exacto.
- Formato en la app: coma decimal y punto de miles desde 1000, con el símbolo detrás: `1.800 ¥`, `10,90 €`, `5.600 ¥`. Divisa sin símbolo conocido: el código ISO (`12,50 CHF`). Sin `Intl`.

**Proveedores**
- Frankfurter: `https://api.frankfurter.dev/v1/{fecha|latest}?base=EUR`.
  - Siempre con base EUR. El tipo cruzado se calcula con `rate[to] / rate[from]`.
  - La URL base es la variable `RATES_URL` del Worker.
  - Sin clave.
- Workers AI: binding `AI` en `apps/api/wrangler.jsonc`, en todos los entornos. El modelo lo fija la tarea 3 en la constante `RECEIPT_MODEL`.
- La imagen de un ticket nunca se guarda ni se escribe en logs ni en Sentry.

**Límites**
- `RECEIPT_READS_PER_DAY = 20` por perfil, con un contador en base de datos, porque Workers Rate Limiting solo admite periodos de 10 o 60 s. La tarea 3 puede ajustar el número.
- Recordar: uno al día (24 h) por deuda (viaje, quien debe, quien cobra), mande quien mande.

**Datos y pruebas**
- Migraciones solo hacia delante, generadas con `pnpm --filter @app/api db:generate`. El SQL a mano va añadido en la misma migración, con un comentario. El esquema `gastos` se añade a `schemaFilter` de `apps/api/drizzle.config.ts`.
- Contrato `/v1` con cambios solo compatibles (se añade, no se quita). Después de registrar rutas: `pnpm contracts:generate`.
- En Workers cada petición tiene una sola conexión (`createDb` con `max: 1`): dentro de una transacción nunca se consulta nada por la conexión de fuera (puertos, otros repos). Se autoriza antes, como `loadTrip` y `lockTrip` en `viajes/application/access.ts`.
- **Regla nueva:** cada flujo nuevo de la API tiene un caso en `apps/api/src/app.int.test.ts`, que monta `createApp` con todos los repos Drizzle sobre un `createDb` con `max: 1`.
- TDD. Al terminar cada tarea, todo en verde:
  - `pnpm test`;
  - `pnpm typecheck`;
  - `pnpm lint`;
  - `pnpm boundaries`;
  - `pnpm format:check`.
- Tests de integración (`pnpm --filter @app/api test:int`) solo contra un Postgres desechable de Docker:
  1. `docker run -d --rm --name tt-pg-<tarea> -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app -p 55432:5432 postgres:18`
  2. Antes de los tests, `db:migrate` con `DATABASE_URL=postgres://app:app@localhost:55432/app`.
  3. Parar el contenedor al acabar.

  Nunca contra el `.env.local` de la raíz, que apunta a Neon staging. No se leen ni se imprimen `.env*` ni `.dev.vars`.

**App**
- Cada pantalla nueva se hace fiel a su boceto (`disenos/<Nombre>.dc.html`) con piezas de `@app/ui`. Se añade a `apps/mobile/comparar.json` y se comprueba con `pnpm --filter @app/mobile comparar`. La maqueta (`src/maqueta/`, solo con `EXPO_PUBLIC_MAQUETA === "1"`) gana datos de gastos. `check:maqueta` en verde.
- Bocetos:
  - Gastos (`Gastos`);
  - Añadir gasto (`AnadirGasto`);
  - Saldos (`Saldos`);
  - Detalle (`DetalleGasto`);
  - Liquidar (`Liquidar`);
  - Pago registrado (`ExitoLiquidar`);
  - Eliminar (`EliminarGasto`);
  - Ayuda (`AyudaGastos`);
  - Escanear (`EscanearTicket`);
  - Invitar (`Invitar`).
- Textos nuevos en `apps/mobile/src/locales/es.json`, y en `en.json` solo si el espacio de nombres ya existe allí.
- Zonas táctiles de al menos 44 px; `typography` y `fonts`, nunca `fontWeight` con fuente propia; `minHeight` y nunca altura fija con texto.
- Para volver se usa `useGoBack(fallback)` o `router.dismissTo`. Nunca `router.back()` a secas.
- Fronteras: una feature solo importa de otra su `index.ts`. `viajes` no importa `gastos` ni `grupo`: lo que una pantalla de viajes necesite de otra feature le llega como prop desde la ruta.
- Deslizar para recargar con `AppRefreshControl` en Gastos, Saldos y Detalle.

**Git**
- Rama `fase-4`.
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`.
- Identidad: la de la config local.
- Al final de cada mensaje de commit, los trailers de la sesión.
- Etiquetar `v*` despliega producción: solo con el sí del usuario.

**Dos líneas en paralelo** (opcional, como en la fase 3): después de la tarea 5, la línea API (6–13) y la línea app (14–19) solo comparten los contratos de la tarea 5. La línea app arranca con la maqueta y los tipos del contrato.

## Foco de revisión

1. **Importes escritos en español:** `"1.234,56"`, `"12,5"`, `"12.50"`, `" 7 "`, `"0"`, `"12,345"` en EUR y `"5.600"` en JPY. `parseAmount` da `123456`, `1250`, `1250`, `700`, `null` (debe ser mayor que 0), `null` (demasiados decimales) y `5600`. Lo prueba la tarea 4.
2. **Divisas sin decimales en los dos sentidos:** 5.000 JPY a EUR con un tipo de 0,006152741000 da 3076 céntimos (30,76 €), y 10,00 EUR a JPY con tipo 162,530000000000 da 1625 ¥. Las partes de un reparto en JPY no tienen céntimos. Lo prueba la tarea 8.
3. **Editar un gasto donde participa alguien que ya salió:** guardar sin tocar el reparto funciona; añadir a esa persona a un gasto, nuevo o existente, da `422 PARTICIPANT_NOT_ACTIVE`. Lo prueba la tarea 11.
4. **El tipo de «hoy» antes de que el BCE publique:** la caché solo guarda días anteriores a hoy (UTC). Un gasto de hoy no deja el tipo de ayer guardado como el de hoy para siempre. Lo prueba la tarea 10.
5. **Zona horaria rara o ausente en el resumen:** `tz=Mars/Base` o sin `tz` dan `400 VALIDATION` en lugar de un 500. `tz=Pacific/Kiritimati` (UTC+14) cuenta como hoy los gastos de su día local. Lo prueba la tarea 11.

---

## Estructura de archivos

```
packages/shared/src/money.ts               # CURRENCIES, MINOR_UNITS, parseAmount, formatAmount/formatMoney, splitEqually
packages/contracts/src/gastos.ts  (+ schemas.ts, viajes.ts, grupo.ts, notificaciones.ts, errors.ts, index.ts)
apps/api/src/modules/gastos/
  domain/expense.ts  rates.ts  shares.ts  balances.ts  events.ts
  application/expense-repository.ts  expense-repository.contract.ts
  application/exchange-rates.ts  receipt-ocr.ts  trip-participants.ts   # puertos
  application/expense-use-cases.ts  settlement-use-cases.ts  summary.ts  receipt-use-cases.ts  export.ts  trip-deleted.ts
  infrastructure/schema.ts  drizzle-expense-repository.ts  in-memory-expense-repository.ts
  infrastructure/frankfurter-exchange-rates.ts  in-memory-exchange-rates.ts
  infrastructure/workers-ai-receipt-ocr.ts  in-memory-receipt-ocr.ts
  http/routes.ts
  index.ts
apps/api/src/modules/viajes/application/trip-expenses.ts   # puerto TripExpenses (¿hay gastos?)
apps/mobile/src/features/gastos/          # api, hooks, pantallas
apps/mobile/app/viajes/[tripId]/(pestanas)/_layout.tsx  index.tsx  hoy.tsx  gastos.tsx
apps/mobile/app/viajes/[tripId]/gasto/nuevo.tsx  gasto/[expenseId]/index.tsx  editar.tsx  eliminar.tsx
apps/mobile/app/viajes/[tripId]/saldos.tsx  liquidar.tsx  pagado.tsx  escanear.tsx  ayuda-gastos.tsx
scripts/spikes/   (no se commitea: va al scratchpad)
```

---

### Task 1: Orden: deuda de la fase 3

**Files:**
- Modify:
  - `packages/ui/src/LargeTitle.tsx`;
  - los usos de `GroupFailure` en `apps/mobile/src/features/grupo/` (y su definición);
  - las tres copias de verify+requireAuth (búscalas con `grep -rn "requireAuth" apps/api/src`);
  - `apps/api/src/modules/viajes/application/trip-use-cases.ts` (`listTrips`) y el puerto `trip-membership.ts`;
  - `apps/api/src/modules/viajes/application/fake-trip-membership.ts`, que se mueve;
  - `apps/mobile/package.json` (`check:maqueta`).
- Lista de referencia: `docs/fases/fase-3-checklist.md`, sección de pendientes.

**Interfaces:**
- Produces:
  - `TripMembership.rolesOf(profileId: string): Promise<Map<string, TripRole>>`: el rol en cada viaje activo, en una sola consulta. Sustituye `tripIdsOf` más un `roleOf` por viaje en `listTrips`. Si `tripIdsOf` se queda sin usos, se quita.
  - `fake-trip-membership.ts` pasa a `apps/api/src/modules/viajes/testing/` o junto a sus tests. Nunca en `application/`.

- [ ] **Step 1:** test que falla. `listTrips` con 3 viajes hace una sola llamada a `rolesOf` y ninguna a `roleOf`, con un `TripMembership` espía. Añade también el caso de contrato `rolesOf` al test de `createTripMembership`: devuelve los roles de los viajes activos y no los de los que dejó.
- [ ] **Step 2:** comprueba que falla. Run: `pnpm --filter @app/api test -- trip-use-cases`.
- [ ] **Step 3:** implementa:
  - `rolesOf` en el puerto, en `createTripMembership` (sobre `listActiveParticipationsOf`) y en el fake;
  - `LargeTitle` usa `hitSlopTo44`;
  - `GroupFailure` se sustituye por `ApiFailure` y se borra;
  - las tres verificaciones de sesión usan una sola función de `platform/`, con el nombre que ya tenga la más usada;
  - `check:maqueta` ejecuta `pnpm --filter @app/mobile... build` o compara la fecha de `dist` con la de `src` y falla con el mensaje `dist está viejo: ejecuta pnpm build`. Elige lo más simple que funcione en Windows y en el CI.
- [ ] **Step 4:** todo en verde. Ningún cambio visible: `pnpm --filter @app/mobile comparar` sin diferencias nuevas.
- [ ] **Step 5: commit:** `refactor: deuda de la fase 3 (rolesOf, hitSlop, ApiFailure, verificación de sesión)`.

### Task 2: Orden: CI en paralelo, caché de Turborepo y jest sin handle abierto

**Files:**
- Modify: `.github/workflows/ci.yml`, `turbo.json` y la config de jest de `apps/mobile` (y `packages/ui` si usa jest).

**Interfaces:**
- Produces: trabajos `rapidas` (format:check, lint, typecheck y boundaries), `tests` (test), `integracion` (servicio postgres:18, db:migrate, test:int y migraciones al día) y `build` (contrato al día, build, check:maqueta y lint:maestro). Un último trabajo **llamado `ci`** con `needs` de los cuatro, que falla si alguno falló (`if: always()` y comprobando `needs.*.result`). Así el ruleset `main-protegida` (29986164), que exige `ci`, no cambia. Los trabajos `changes` y `auth-contract` siguen igual.

- [ ] **Step 1:** encuentra el handle abierto: `pnpm --filter @app/mobile exec jest --detectOpenHandles`. Arregla la causa (temporizador, query client o listener sin cerrar) y quita `--forceExit` donde esté. Run de comprobación: jest termina solo, sin el aviso «Jest did not exit».
- [ ] **Step 2:** `turbo.json`: `inputs`, `outputs` y `env` de `lint`, `typecheck`, `test` y `build`, para que el resultado cacheado sea correcto. `build` lleva `outputs: ["dist/**"]`. Las variables que cambian el resultado (por ejemplo `EXPO_PUBLIC_*`) van en `env`. `test:int` sigue con `cache: false`.
- [ ] **Step 3:** `ci.yml`: los cuatro trabajos y el agregador `ci`. Cada trabajo restaura y guarda `.turbo` con `actions/cache`, clave `turbo-${{ runner.os }}-${{ github.job }}-${{ github.sha }}` y `restore-keys` `turbo-${{ runner.os }}-${{ github.job }}-`. Las tareas se ejecutan con `pnpm turbo run … --cache-dir=.turbo`. Si los scripts de la raíz ya llaman a `turbo run`, basta con pasar el `cache-dir` por `TURBO_CACHE_DIR`.
- [ ] **Step 4:** verificación en GitHub al abrir la PR de la fase: los cuatro trabajos corren en paralelo, `ci` sale verde, y una segunda ejecución sin cambios (re-run) muestra `FULL TURBO` o aciertos de caché en lint, typecheck y test. Se apunta el tiempo antes y después en el checklist.
- [ ] **Step 5: commit:** `ci: trabajos en paralelo, caché de Turborepo y jest sin --forceExit`.

### Task 3: Prueba de proveedores: Frankfurter desde un Worker y lectura de tickets (con el resultado en el checklist)

Es una prueba desechable: nada de esta tarea entra en el código del producto. Los scripts van al scratchpad de la sesión.

**Files:**
- Create: `docs/fases/fase-4-checklist.md`, con la sección «Prueba de proveedores» y la plantilla de criterios del spec §7 (como `docs/fases/fase-3-checklist.md`).

**Interfaces:**
- Produces, apuntados en el checklist y en el ledger:
  - si Frankfurter responde desde Workers;
  - la lista de divisas que publica;
  - `RECEIPT_MODEL`;
  - aciertos sobre 20;
  - neuronas gastadas por lectura;
  - el `RECEIPT_READS_PER_DAY` final;
  - **`ESCANEO = sí|no`**, que deciden las tareas 12 y 18.

- [ ] **Step 1: Frankfurter desde Workers.** Un Worker mínimo en el scratchpad con `wrangler dev --remote` (no se despliega) que hace `fetch("https://api.frankfurter.dev/v1/2026-12-18?base=EUR")` y `…/v1/currencies` y devuelve el estado y el cuerpo. Pasa si da 200 con `rates.JPY`. Si falla, para y apunta el fallo: la tarea 10 necesita otro proveedor y es una decisión del usuario.
- [ ] **Step 2: tickets.** Descarga 20 imágenes del split `test` del conjunto `naver-clova-ix/cord-v2` de Hugging Face (CC BY 4.0) a una carpeta nueva del scratchpad, con su `ground_truth` (`gt_parse.total.total_price`). Nunca dentro del repo.
- [ ] **Step 3:** un Worker mínimo con el binding `AI` y `wrangler dev --remote`, que recibe una imagen y pide al modelo JSON con `{ total, currency, merchant, date }`. Prueba primero `@cf/meta/llama-4-scout-17b-16e-instruct`. Si no da la talla, `@cf/mistralai/mistral-small-3.1-24b-instruct`. Un script de node del scratchpad manda las 20 y compara `total` con la verdad, quitando separadores. CORD está en rupias indonesias (IDR, que está en la lista).
- [ ] **Step 4:** apunta los resultados en el checklist. `ESCANEO = sí` si acierta al menos 15 de 20. Calcula `RECEIPT_READS_PER_DAY` para que 20 lecturas por persona quepan con holgura en la cuota gratuita diaria (10.000 neuronas). Si no caben, baja el límite y apúntalo.
- [ ] **Step 5:** borra las imágenes descargadas.
- [ ] **Step 6: commit:** `docs(fase-4): checklist y resultado de la prueba de proveedores`.

### Task 4: Divisas ampliadas y dinero en `@app/shared`

**Files:**
- Modify: `packages/shared/src/money.ts` (y su test); `packages/contracts/src/schemas.ts` (`CURRENCIES` pasa a venir de `@app/shared` o a ser la misma lista, sin duplicar).
- Move: `formatAmount` y `formatMoney` salen de `apps/mobile/src/features/viajes/format.ts` a `@app/shared`. `viajes` los importa de allí.

**Interfaces:**
- Produces (en `@app/shared`):
  - `Currency` (unión de las 31), `CURRENCIES` y `MINOR_UNITS: Record<Currency, number>`;
  - `parseAmount(text: string, currency: Currency): number | null`:
    - acepta coma o punto como decimal y punto como separador de miles;
    - con 0 decimales, un punto seguido de 3 cifras es de miles;
    - devuelve `null` si queda en 0 o menos, si tiene más decimales que la divisa o si no es un número;
  - `formatAmount(money: Money): string` y `formatMoney(money: Money): string`, con el formato de las restricciones globales;
  - `CURRENCY_SYMBOLS: Partial<Record<Currency, string>>`: `EUR €`, `USD US$`, `GBP £`, `JPY ¥` y los que tengan uno claro. El resto usa el código;
  - `splitEqually(totalMinor: number, count: number): number[]`: partes enteras que suman `totalMinor`, con el resto repartido de una en una desde el principio.

- [ ] **Step 1: tests que fallan:**
  - los casos 1 del Foco de revisión;
  - `formatMoney({amountMinor:1800,currency:"JPY"})` da `"1.800 ¥"`;
  - `formatMoney({amountMinor:1090,currency:"EUR"})` da `"10,90 €"`;
  - `formatMoney({amountMinor:123456789,currency:"EUR"})` da `"1.234.567,89 €"`;
  - `formatMoney({amountMinor:1250,currency:"CHF"})` da `"12,50 CHF"`;
  - `splitEqually(1000,3)` da `[334,333,333]` y `splitEqually(1,3)` da `[1,0,0]`;
  - `MINOR_UNITS.ISK === 0`;
  - `CURRENCIES.length === 31`;
  - el contrato: `CurrencySchema.safeParse("CHF").success === true` (cambia el test que hoy espera `false`).
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. Actualiza los usos de `formatMoney` de `viajes` y el selector de moneda del perfil, que pasa a ofrecer la lista entera.
- [ ] **Step 4:** en verde, incluidos los tests de pantallas que comparan importes: `3000 ¥` pasa a `3.000 ¥`.
- [ ] **Step 5: commit:** `feat(shared): 31 divisas del BCE, parseAmount y formato con miles`.

### Task 5: Contratos de gastos, moneda del viaje, rol «Solo gastos», unir fichas y avisos nuevos

**Files:**
- Create: `packages/contracts/src/gastos.ts` (y su test).
- Modify: `viajes.ts`, `grupo.ts`, `notificaciones.ts`, `errors.ts` e `index.ts` de `packages/contracts/src`.

**Interfaces:**
- Produces (nombres de esquema y ruta para la API y la app):
  - **`viajes`:**
    - `TripSummary` y `Trip` ganan `currency: Currency`;
    - crear un viaje acepta `currency` opcional (por defecto la del perfil);
    - editarlo acepta `currency` opcional.
  - **`grupo`:**
    - `InvitableRoleSchema` pasa a `["traveler","spender","viewer"]` y el rol de un viajero admite `spender`;
    - `AcceptInvitationBody = { claimGuestId?: uuid }`;
    - ruta `GET /v1/invitaciones/{token}/sin-cuenta`, privada, que devuelve `{ guests: { id, displayName }[] }`;
    - ruta `POST /v1/viajes/{tripId}/viajeros/{participantId}/deshacer-union`, que devuelve el `Traveler` restaurado;
    - `Traveler` gana `claimedFromName: string | null`, visible solo para el organizador; para los demás, `null`.
  - **`gastos`** (`ExpenseCategory = "food"|"activities"|"transport"|"lodging"`, `SplitMode = "equal"|"exact"`, `RateSource = "provider"|"manual"`, `SettlementMethod = "cash"|"transfer"|"other"`):
    - `ExpenseInput = { description (1–80), category, amount: Money, spentAt: ISO, paidBy: uuid, stopId: uuid|null, split: { mode: "equal", participants: uuid[] } | { mode: "exact", shares: { participantId, amountMinor }[] }, chargedMinor?: number }`. Si `chargedMinor` viene, es el importe cobrado en la moneda del viaje (`rate_source = manual`);
    - `Expense = { id, tripId, description, category, amount: Money, converted: Money, rate: string|null, rateDate: string|null, rateSource, spentAt, paidBy, stopId, splitMode, shares: { participantId, amount: Money, converted: Money }[], createdBy: { participantId, name }, updatedBy: { participantId, name } | null, createdAt, updatedAt }`;
    - `ExpensesSummary = { currency, total: Money, today: Money, byCategory: { category, total: Money }[], myBalance: Money, recent: Expense[] }`, con `recent` de los últimos 5;
    - `Balances = { currency, total: Money, myShare: Money, people: { participantId, name, kind: "member"|"guest", active: boolean, balance: Money }[], transfers: { from, to, amount: Money }[], settlements: Settlement[] }`;
    - `Settlement = { id, from, to, amount: Money, method, createdBy: { participantId, name }, createdAt }`;
    - `SettlementInput = { from, to, amountMinor, method }`;
    - `ReceiptReading = { amount: Money|null, merchant: string|null, date: string|null }`;
    - `ReceiptInput = { imageBase64: string (máx. 2.000.000 caracteres), mimeType: "image/jpeg"|"image/png" }`.
  - **Rutas** (`/v1/viajes/{tripId}/…`):
    - `GET gastos` (`ExpensesSummary`, query `tz` obligatoria, zona IANA);
    - `GET gastos/lista` (`{ expenses: Expense[] }`, todos, por `spentAt` descendente);
    - `POST gastos`;
    - `GET`, `PUT` y `DELETE gastos/{expenseId}`;
    - `GET saldos`;
    - `POST pagos`;
    - `DELETE pagos/{settlementId}`;
    - `POST saldos/recordar` (`{ from, to }`);
    - `GET gastos/resumen-texto` (`{ text }`);
    - `POST tickets` (`ReceiptReading`).
  - **Errores nuevos:**
    - `422 SPLIT_MISMATCH` (las partes no suman el total);
    - `422 PARTICIPANT_NOT_ACTIVE`;
    - `503 RATES_UNAVAILABLE`;
    - `409 TRIP_CURRENCY_LOCKED`;
    - `429 REMINDER_TOO_SOON`;
    - `429 RECEIPT_LIMIT`;
    - `422 RECEIPT_UNREADABLE`;
    - `409 GUEST_ALREADY_CLAIMED`.
  - **`notificaciones`:**
    - tipos `expense_added`, `payment_reminder` y `guest_claimed`;
    - `Notification` gana `detail: { text: string|null; amount: Money|null; count: number|null; subjectName: string|null } | null`;
    - `role` admite `spender`.

- [ ] **Step 1: tests que fallan.** Los de esquema:
  - `ExpenseInput` rechaza `split.participants` vacío;
  - rechaza `amount.amountMinor <= 0`;
  - rechaza `description` de 81 caracteres;
  - `ReceiptInput` rechaza 2.000.001 caracteres;
  - `InvitableRoleSchema` acepta `spender`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa los esquemas y las rutas (`createRoute`).
- [ ] **Step 4:** en verde. Run: `pnpm --filter @app/contracts test`.
- [ ] **Step 5: commit:** `feat(contracts): gastos, moneda del viaje, rol Solo gastos y unir fichas sin cuenta`.

### Task 6: `viajes`: moneda del viaje, bloqueo con gastos y rol `spender`

**Files:**
- Modify:
  - `apps/api/src/modules/viajes/` (dominio del viaje, `schema.ts`, repositorio, casos de uso, `access.ts`, `trip-membership.ts` y rutas);
  - la migración nueva `apps/api/drizzle/0006_*.sql`.
- Create: `apps/api/src/modules/viajes/application/trip-expenses.ts`.

**Interfaces:**
- Consumes: el contrato de la tarea 5.
- Produces:
  - `TripRole = "organizer"|"traveler"|"spender"|"viewer"`;
  - `ALLOWED.spender = ["read"]`;
  - puerto `TripExpenses { hasActivity(tripId: string): Promise<boolean> }`. Lo implementa `gastos` en la tarea 11; hasta entonces, `app.ts` conecta `{ hasActivity: async () => false }`;
  - `trips.currency` (`text`, no nulo). En la migración, el backfill toma la moneda del perfil de `owner_profile_id`, o `'EUR'`, tras el comentario `-- backfill: moneda de cada viaje existente`.

- [ ] **Step 1: tests que fallan:**
  - crear sin `currency` usa la del perfil;
  - editar `currency` con `hasActivity = true` da `409 TRIP_CURRENCY_LOCKED`;
  - con `false` la cambia;
  - un `spender` recibe 403 al editar el plan y 200 al leer;
  - `backfill.int.test.ts` de la migración, como el de la fase 3: un viaje anterior con dueño en JPY queda en JPY, uno sin perfil en EUR, y repetir el SQL no cambia nada.
- [ ] **Step 2:** comprueba que fallan (unitarios y `test:int` con Docker).
- [ ] **Step 3:** implementa. Genera la migración y añade el backfill a mano.
- [ ] **Step 4:** en verde, con la comprobación «migraciones al día».
- [ ] **Step 5: commit:** `feat(viajes): moneda del viaje y rol Solo gastos`.

### Task 7: `grupo`: rol `spender`, unir una ficha sin cuenta y deshacerlo

**Files:**
- Modify: dominio, `schema.ts`, repositorio (contrato, memoria y Drizzle), `invitation-use-cases.ts`, `member-use-cases.ts`, `account-deleted.ts`, `events.ts`, `membership.ts`, `http/routes.ts` e `index.ts` de `apps/api/src/modules/grupo/`; la migración nueva.

**Interfaces:**
- Produces:
  - `ParticipantRole` gana `spender` y `Participant` gana `claimedFromName: string|null` (columna `claimed_from_name`);
  - `acceptInvitation(deps, profileId, token, opts?: { claimGuestId?: string })`. Con `claimGuestId`, valida que sea una persona sin cuenta activa del mismo viaje (si no, 404) y que la cuenta no tenga ya fila en el viaje (si la tiene, se ignora el `claimGuestId` y se reactiva su fila, como hoy). La fila gana `profileId`, el `role` de la invitación, el `displayName` del perfil y `claimedFromName` con el nombre anterior. Se hace con una actualización condicional `WHERE profile_id IS NULL AND role = 'guest' AND left_at IS NULL`; si no toca nada, `409 GUEST_ALREADY_CLAIMED`;
  - `listClaimableGuests(deps, profileId, token): Promise<{ id: string; displayName: string }[]>`. Solo para una invitación válida; la lista va vacía si la cuenta ya tiene fila en el viaje;
  - `undoGuestClaim(deps, profileId, tripId, participantId): Promise<TravelerView>`. Solo el organizador y solo si `claimedFromName !== null`. La fila vuelve a `profileId = null`, `role = 'guest'`, `displayName = claimedFromName` y `claimedFromName = null`. Se inserta una fila nueva para la cuenta con el rol que tenía y `joinedAt = now`. Todo en una transacción, autorizando antes;
  - evento `GuestClaimed` (`"grupo.GuestClaimed"`, `+ organizerProfileId, guestName, memberProfileId`);
  - `AccountDeleted`: además de lo que ya hace, pone `claimedFromName = null`;
  - `createTripMembership` devuelve `spender` en `roleOf` y `rolesOf`, y gana `participantsOf(tripId): Promise<{ id; profileId: string|null; displayName; role: ParticipantRole; joinedAt; leftAt }[]>` (todos, también los que salieron, por `joinedAt`).

- [ ] **Step 1: tests que fallan:**
  - unir con `claimGuestId` conserva el `participantId` de la ficha (los gastos de la tarea 11 se apoyan en eso);
  - dos aceptaciones a la vez con el mismo `claimGuestId` dejan una sola unión y la otra recibe 409;
  - deshacer devuelve la ficha y crea la fila nueva;
  - deshacer sin ser organizador da 403;
  - deshacer sin `claimedFromName` da 404;
  - `listClaimableGuests` no enseña personas sin cuenta que salieron;
  - `changeRole` a `spender` funciona;
  - el borrado de cuenta limpia `claimedFromName`;
  - un caso en `app.int.test.ts`: aceptar con `claimGuestId` y deshacer, con la API compuesta.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa, con la migración.
- [ ] **Step 4:** en verde, `test:int` incluido.
- [ ] **Step 5: commit:** `feat(grupo): rol Solo gastos y unir una ficha sin cuenta con su cuenta`.

### Task 8: `gastos`: dominio (tipos, conversión, reparto y saldos)

**Files:**
- Create: `apps/api/src/modules/gastos/domain/expense.ts`, `rates.ts`, `shares.ts`, `balances.ts` y `events.ts`, con sus tests.

**Interfaces:**
- Produces:
  - `Expense`, `ExpenseShare = { participantId; position; amountMinor; convertedMinor }` y `Settlement` (como en el contrato, con ids de participante);
  - `crossRate(eurRates: Record<Currency, string>, from: Currency, to: Currency): string`: el decimal de 12 decimales de `rate[to]/rate[from]`, con aritmética exacta (`BigInt` sobre los decimales en texto) y redondeo mitad hacia arriba. `EUR` vale `"1"`;
  - `convert(amountMinor: number, from: Currency, to: Currency, rate: string): number`. Es `amountMinor × rate × 10^(minor(to) − minor(from))`, con `BigInt` y redondeo mitad hacia arriba al final;
  - `buildShares(input: { totalMinor: number; convertedMinor: number; split: SplitInput; order: string[] }): ExpenseShare[]`:
    - en `equal`, las partes originales salen de `splitEqually` en el orden de `order` filtrado a los participantes elegidos;
    - en `exact`, son las dadas y deben sumar `totalMinor` (si no, `DomainError("SPLIT_MISMATCH", …, 422)`);
    - las convertidas se reparten de `convertedMinor` en proporción a las originales: el suelo de cada una, y luego los céntimos que faltan uno a uno desde la primera posición. `position` es el índice en ese orden;
  - `computeBalances(expenses, settlements, participants): Map<string, number>`, con lo pagado − lo que le toca + pagos hechos − pagos recibidos;
  - `suggestTransfers(balances: Map<string, number>): { from; to; amountMinor }[]`: el que más debe paga al que más le deben, y se repite. En un empate va primero el `participantId` menor (comparación de texto);
  - eventos `ExpenseAdded` (`"gastos.ExpenseAdded"`: `tripId, tripName, expenseId, description, converted: Money, actorProfileId, recipientProfileIds: string[]`) y `PaymentReminded` (`"gastos.PaymentReminded"`: `tripId, tripName, debtorProfileId, creditorName, amount: Money, actorProfileId, actorName`).

- [ ] **Step 1: tests que fallan:**
  - el caso 2 del Foco de revisión;
  - `crossRate({EUR:"1",JPY:"162.53",USD:"1.0412"},"JPY","EUR")` da `"0.006152710269"`. Compruébalo a mano en el test con la división exacta;
  - `buildShares` con `equal`, total 1000 y 3 personas: originales `[334,333,333]`;
  - con total 5000 JPY, convertido 3076 y 3 personas: convertidas `[1026,1025,1025]`, que suman 3076;
  - `exact` con partes que suman 999 de 1000 lanza `SPLIT_MISMATCH`;
  - **propiedad**, con 200 casos de un generador con semilla fija: para gastos aleatorios en 3 divisas y entre 2 y 6 personas, la suma de `computeBalances` es 0 y barajar los gastos no cambia el resultado;
  - `suggestTransfers({a:-913,b:-2644,c:3557})` da `[{from:"b",to:"c",amountMinor:2644},{from:"a",to:"c",amountMinor:913}]`;
  - tras registrar un pago de 913 de `a` a `c`, `a` queda en 0;
  - un pago mayor que la deuda invierte el saldo.
- [ ] **Step 2:** comprueba que fallan. Run: `pnpm --filter @app/api test -- gastos/domain`.
- [ ] **Step 3:** implementa. Nada de `number` con decimales en el camino del dinero.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(gastos): dominio de conversión, reparto y saldos`.

### Task 9: `gastos`: esquema, migración y repositorio

**Files:**
- Create: `apps/api/src/modules/gastos/infrastructure/schema.ts`, `drizzle-expense-repository.ts` e `in-memory-expense-repository.ts`; `application/expense-repository.ts` y `expense-repository.contract.ts`; la migración nueva.
- Modify: `apps/api/drizzle.config.ts` (`schemaFilter` gana `"gastos"`).

**Interfaces:**
- Produces:
  - **Tablas del esquema `gastos`**, sin claves foráneas a otros esquemas:
    - `expenses`, con `rate` y `rate_date` nulos, `rate_source`, `converted_minor` y un índice `(trip_id, spent_at desc)`;
    - `expense_shares`, con clave `(expense_id, participant_id)`, `position`, `amount_minor`, `converted_minor` y borrado en cascada con el gasto;
    - `settlements`, con índice `(trip_id)`;
    - `exchange_rates`, con `date` (clave), `rates` jsonb (base EUR, valores en texto) y `published_date`;
    - `reminders`, con clave `(trip_id, debtor_id, creditor_id)` y `last_sent_at`;
    - `receipt_reads`, con clave `(profile_id, day)` y `count`.
  - **`ExpenseRepository`:**
    - `insertExpense(e)` y `updateExpense(e)` (con las partes; reemplaza las partes en la misma transacción);
    - `deleteExpense(id)`, `findExpense(id)` y `listExpenses(tripId)`;
    - `insertSettlement(s)`, `deleteSettlement(id)`, `findSettlement(id)` y `listSettlements(tripId)`;
    - `hasActivity(tripId)`;
    - `deleteTripData(tripId)`;
    - `touchReminder(tripId, debtorId, creditorId, now, minGapMs): Promise<boolean>`: un upsert condicional que devuelve `false` si el último fue hace menos de `minGapMs`;
    - `incrementReceiptReads(profileId, day, limit): Promise<boolean>`: un upsert condicional que devuelve `false` si ya llegó al límite;
    - `getRates(date)` y `putRates(date, rates, publishedDate)`;
    - `listForParticipant(participantIds: string[])`, para la exportación;
    - `withTransaction(fn)`.

- [ ] **Step 1: tests de contrato** que comparten memoria y Drizzle (este en `*.int.test.ts`):
  - insertar y leer un gasto con 3 partes conserva `position` y `converted_minor`;
  - actualizar cambia las partes;
  - borrar el gasto borra sus partes;
  - `touchReminder` devuelve `true` y luego `false` dentro de 24 h, y `true` a las 24 h y 1 ms;
  - `incrementReceiptReads` con límite 2 devuelve `true`, `true` y `false`;
  - `deleteTripData` deja el viaje sin filas;
  - `hasActivity` es `true` con un pago aunque no haya gastos.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración.
- [ ] **Step 4:** en verde, `test:int` y «migraciones al día».
- [ ] **Step 5: commit:** `feat(gastos): esquema y repositorio`.

### Task 10: `gastos`: tipos de cambio con Frankfurter (`ExchangeRates`)

**Files:**
- Create: `application/exchange-rates.ts`, `infrastructure/frankfurter-exchange-rates.ts` e `in-memory-exchange-rates.ts` (con tests).
- Modify: `apps/api/src/platform/config.ts` (`RATES_URL`, por defecto `https://api.frankfurter.dev/v1`) y `apps/api/wrangler.jsonc` (la variable en cada entorno).

**Interfaces:**
- Produces:
  - `ExchangeRates { eurRatesOn(date: string /* YYYY-MM-DD */): Promise<{ rates: Record<Currency,string>; publishedDate: string }> }`;
  - `FrankfurterExchangeRates({ baseUrl, fetch, repo, today: () => string, timeoutMs: 5000 })`:
    - mira primero `repo.getRates(date)`;
    - si no está, pide `${baseUrl}/${date >= today ? "latest" : date}?base=EUR`;
    - guarda en la caché solo si `date < today`;
    - los números de la respuesta se pasan a texto sin perder dígitos (lee el cuerpo como texto y usa los literales, o `String(n)`, que en los tipos del BCE, de hasta 5 decimales, es exacto);
    - cualquier fallo o tiempo agotado lanza `DomainError("RATES_UNAVAILABLE", …, 503)`.

- [ ] **Step 1: tests que fallan** con un `fetch` falso:
  - un día pasado se pide una vez y la segunda sale de la caché;
  - el caso 4 del Foco de revisión: `date == today` pide `latest` y no guarda;
  - fecha futura pide `latest`;
  - 500, red caída o 6 s de espera dan `RATES_UNAVAILABLE`;
  - el texto de `JPY` conserva `"162.53"`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(gastos): tipos de cambio con Frankfurter y caché por día`.

### Task 11: `gastos`: casos de uso, rutas y composición

**Files:**
- Create: `application/trip-participants.ts`, `expense-use-cases.ts`, `settlement-use-cases.ts`, `summary.ts`, `export.ts` y `trip-deleted.ts`; `http/routes.ts`; `index.ts`.
- Modify: `apps/api/src/app.ts`, `apps/api/src/main.ts` (repositorio Drizzle y Frankfurter), `apps/api/src/app.int.test.ts` y `apps/api/src/test-support.ts` si arma dependencias.

**Interfaces:**
- Consumes:
  - de la tarea 6, `TripExpenses`;
  - de la tarea 7, `participantsOf` y `roleOf` (por un puerto propio);
  - de las tareas 8, 9 y 10, todo lo anterior.
- Produces:
  - puerto `TripParticipants { roleOf(tripId, profileId): Promise<TripRole|null>; list(tripId): Promise<ParticipantInfo[]>; tripInfo(tripId): Promise<{ name: string; currency: Currency } | null> }`, conectado en `app.ts` sobre `membership` y `tripRepository`. `gastos` no importa `grupo` ni `viajes`;
  - casos de uso: `createExpense`, `updateExpense`, `deleteExpense`, `getExpense`, `listExpenses`, `getSummary(tz)`, `getBalances`, `recordSettlement`, `undoSettlement`, `remind`, `summaryText`;
  - `registerGastosRoutes(app, deps)` y `GASTOS_RATE_POLICIES` (añadido a `rate-limit-policies.test.ts`);
  - `createTripExpenses(repo): TripExpenses`;
  - el suscriptor de `viajes.TripDeleted`, que llama a `deleteTripData`;
  - la contribución a la exportación de datos.
- Reglas (spec §2 y §6.2):
  - **Escritura:** `organizer`, `traveler` y `spender`. Sin rol, 404; `viewer`, 403.
  - **Al crear o editar:**
    - el pagador y cada participante del reparto deben estar activos, salvo que en una edición ya estuvieran en ese gasto con ese papel; si no, `422 PARTICIPANT_NOT_ACTIVE`;
    - `order` = participantes por `joinedAt`;
    - si `amount.currency` es la del viaje: `rate = "1"`, `rateSource = provider`, `convertedMinor = amountMinor` y no se llama al proveedor;
    - si viene `chargedMinor`: `rateSource = manual`, `rate = null`, `rateDate = null`, `convertedMinor = chargedMinor` y no se llama al proveedor;
    - en otro caso, `eurRatesOn(fecha local de spentAt)` y luego `crossRate` y `convert`.
  - **Al editar:** si no cambian ni `amount`, ni `currency`, ni el día de `spentAt`, ni llega `chargedMinor`, se conservan `rate`, `rateDate`, `rateSource` y `convertedMinor`. Si cambian y el gasto era `manual` sin `chargedMinor` nuevo, se pasa a `provider`; la app ya avisó.
  - Las partes se recalculan siempre que cambia el reparto o el convertido.
  - **Fecha del tipo:** el día de `spentAt` en UTC.
  - **`getSummary`:**
    - `today` suma los gastos con `spentAt` dentro del día actual en la zona `tz`;
    - `tz` se valida con `Intl.DateTimeFormat` (en Workers sí está). Si no vale, 400;
    - `myBalance` es el del participante de quien pregunta.
  - **`recordSettlement`:** `from !== to`, los dos del viaje (activos o no) e importe mayor que 0.
  - **`remind`:**
    - `to` es quien cobra y `from` quien debe;
    - quien debe tiene que tener cuenta y su saldo debe ser negativo frente a esa deuda; si no, 409;
    - `touchReminder` con 24 h; si devuelve `false`, `429 REMINDER_TOO_SOON`;
    - publica `PaymentReminded`.
  - **`createExpense`** publica `ExpenseAdded` con `recipientProfileIds` = participantes del reparto con cuenta, menos quien lo crea.
  - **`summaryText`** es un texto en español:
    - total;
    - una línea «Nombre: +12,30 €» por persona;
    - «Quién paga a quién:» con las transferencias;
    - el nombre del viaje arriba.
  - **Transacciones:** se autoriza y se pide el tipo antes; la escritura va en `withTransaction` sin llamar a puertos dentro.
  - `viajes` recibe `createTripExpenses(repo)` en lugar del de la tarea 6.

- [ ] **Step 1: tests que fallan** (casos de uso, con repos en memoria):
  - el caso 3 del Foco de revisión;
  - el caso 5 del Foco de revisión (`tz` inválida da 400; Kiritimati cuenta su día);
  - `viewer` recibe 403 en cada ruta de escritura, y alguien de fuera 404 (tests de rutas, uno por ruta);
  - un `spender` edita un gasto ajeno;
  - editar solo la descripción no llama a `eurRatesOn`;
  - editar el importe sí llama;
  - `chargedMinor` no llama;
  - un gasto `manual` al que se le cambia el importe sin `chargedMinor` pasa a `provider`;
  - `RATES_UNAVAILABLE` no impide un gasto en la moneda del viaje;
  - recordar dos veces en el mismo día da 429;
  - recordar a una persona sin cuenta da 409;
  - borrar un viaje borra sus gastos;
  - `summaryText` de un viaje de 3 personas coincide con un texto esperado fijo.
- [ ] **Step 2: casos en `app.int.test.ts`**, con la API compuesta sobre Postgres:
  - un viaje en EUR con un gasto en EUR a partes iguales, otro en JPY con importes exactos (con `InMemoryExchangeRates` inyectado en `createApp`) y un pago parcial. `GET saldos` suma 0 y da las transferencias esperadas;
  - editar el viaje a otra moneda da 409.
- [ ] **Step 3:** comprueba que fallan.
- [ ] **Step 4:** implementa y conecta en `app.ts` y `main.ts`. `AppDeps` gana `expenseRepository` y `exchangeRates`. `pnpm contracts:generate`.
- [ ] **Step 5:** en verde, `test:int` incluido.
- [ ] **Step 6: commit:** `feat(gastos): gastos, saldos, pagos y recordatorios en la API`.

### Task 12: `gastos`: leer tickets (`ReceiptOcr`), solo si `ESCANEO = sí`

Si la tarea 3 dio `ESCANEO = no`, esta tarea no se hace. Se apunta en el ledger y el checklist, y la ruta `POST tickets` del contrato se queda sin registrar. La tarea 5 la añadió al contrato: en ese caso se quita de ella antes de cerrar la fase, para no publicar una ruta que no existe.

**Files:**
- Create: `application/receipt-ocr.ts` y `receipt-use-cases.ts`; `infrastructure/workers-ai-receipt-ocr.ts` e `in-memory-receipt-ocr.ts`.
- Modify: `apps/api/wrangler.jsonc` (`"ai": { "binding": "AI" }` en todos los entornos), `main.ts`, `app.ts` y `http/routes.ts`.

**Interfaces:**
- Produces:
  - `ReceiptOcr { read(image: { bytes: Uint8Array; mimeType: string }): Promise<{ total: string|null; currency: string|null; merchant: string|null; date: string|null }> }`;
  - `WorkersAiReceiptOcr({ ai, model: RECEIPT_MODEL })`, con el mismo prompt de la tarea 3 y la respuesta pasada por un esquema zod que tolera campos que faltan;
  - `readReceipt(deps, profileId, tripId, input): Promise<ReceiptReading>`:
    - exige rol de escritura;
    - pasa `incrementReceiptReads(profileId, día UTC, RECEIPT_READS_PER_DAY)`; si es `false`, `429 RECEIPT_LIMIT`;
    - decodifica el base64;
    - normaliza `total` con `parseAmount` en la divisa leída (si no es de la lista, `amount = null`);
    - si no sale nada útil, `422 RECEIPT_UNREADABLE`;
    - nunca escribe la imagen en logs.

- [ ] **Step 1: tests que fallan** con `InMemoryReceiptOcr`:
  - el límite: 20 lecturas sí, la 21 da 429;
  - un `viewer` recibe 403;
  - un `total` `"5.600"` con `JPY` da `{amountMinor:5600,currency:"JPY"}`;
  - una divisa fuera de la lista da `amount: null`;
  - un test de que el logger falso no recibe la imagen ni el base64 en ningún caso de error.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde. Si se puede, prueba manual con `wrangler dev --remote` y un ticket del conjunto, y apúntalo.
- [ ] **Step 5: commit:** `feat(gastos): leer tickets con Workers AI`.

### Task 13: `notificaciones`: gasto añadido, recordatorio y ficha reclamada

**Files:**
- Modify: el dominio, `schema.ts` (columna `detail` jsonb nula), los repositorios, `subscribers.ts` y las rutas de `apps/api/src/modules/notificaciones/`; la migración nueva.

**Interfaces:**
- Consumes: `ExpenseAdded` y `PaymentReminded` (tarea 8) y `GuestClaimed` (tarea 7).
- Produces:
  - `expense_added`:
    - un aviso para cada `recipientProfileIds`, con `detail = { text: description, amount: converted, count: 1, subjectName: null }`;
    - se agrupa como `plan_changed` (misma ventana, `PLAN_CHANGED_WINDOW_MINUTES`): si ya hay un `expense_added` del mismo autor, viaje y destinatario dentro de la ventana, se sube `count`, se pone `text = null` y `amount = null` y se actualiza `createdAt`;
  - `payment_reminder`, para quien debe, con `detail = { amount, subjectName: creditorName }` y `actorName` de quien lo manda;
  - `guest_claimed`, para el organizador, con `detail.subjectName = guestName` y `actorName` el de la cuenta.

- [ ] **Step 1: tests que fallan:**
  - tres `ExpenseAdded` seguidos del mismo autor dan un aviso con `count = 3`;
  - el autor no recibe aviso;
  - el recordatorio llega solo a quien debe;
  - `GuestClaimed` llega al organizador;
  - al borrar una cuenta, su nombre en `actorName` de estos avisos pasa a «Antiguo miembro», como los demás.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa, con la migración.
- [ ] **Step 4:** en verde, `test:int` incluido.
- [ ] **Step 5: commit:** `feat(notificaciones): avisos de gastos, recordatorios y fichas reclamadas`.

### Task 14: App: barra del viaje (Plan · Hoy · Gastos)

**Files:**
- Create: `apps/mobile/app/viajes/[tripId]/(pestanas)/_layout.tsx` y `gastos.tsx` (de momento solo monta `ExpensesScreen` de la tarea 16 o un marcador que esa tarea sustituye).
- Move: `app/viajes/[tripId]/index.tsx` y `hoy.tsx` dentro de `(pestanas)/`. Las URLs no cambian.
- Modify: `apps/mobile/src/navigation/navigation.test.tsx` (o un test nuevo `trip-tabs.test.tsx`).

**Interfaces:**
- Produces:
  - un `Tabs` de Expo Router con `TabBar` de `@app/ui` y los iconos `map` (Plan), `sun` (Hoy) y `wallet` (Gastos). Si `TabBar` no tiene esos iconos, se añaden a `@app/ui`, con el mismo trazo que los demás;
  - la barra principal de la app no se ve dentro del viaje, porque `viajes` está fuera de `(tabs)`;
  - «atrás» desde cualquier pestaña (botón de cabecera, gesto o atrás de Android) lleva a Mis viajes: el `useGoBack` de las pantallas del viaje usa el fallback `/(tabs)/mis-viajes` y la pila de pestañas no acumula historial (`backBehavior: "none"`).

- [ ] **Step 1: tests que fallan** (de navegación, como los de `src/navigation/`):
  - desde Mis viajes, abrir un viaje enseña Plan con la barra del viaje;
  - pulsar Gastos y luego atrás vuelve a Mis viajes;
  - un aviso que abre `/viajes/<id>/ficha` sigue abriendo la ficha encima de las pestañas, y atrás vuelve al viaje;
  - crear un viaje termina en Plan.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde. `comparar` con Timeline y Hoy sin diferencias nuevas, salvo la barra.
- [ ] **Step 5: commit:** `feat(mobile): barra propia del viaje con Plan, Hoy y Gastos`.

### Task 15: App: moneda del viaje

**Files:**
- Modify: `apps/mobile/src/features/viajes/TripFormScreen.tsx` (y `NewTripScreen` si crea) y la API de la feature `viajes`.
- Create: `apps/mobile/src/ui/CurrencyPicker.tsx` si no hay un selector reutilizable. Lo usan también el perfil y Añadir gasto.

**Interfaces:**
- Produces:
  - `CurrencyPicker({ value: Currency; onChange(c: Currency): void; disabled?: boolean; hint?: string })`: lista de las 31 con código y nombre en español, con la del perfil arriba;
  - el formulario del viaje enseña «Moneda de los gastos». Si la API responde `TRIP_CURRENCY_LOCKED`, el selector se desactiva con la pista «No se puede cambiar: el viaje ya tiene gastos».

- [ ] **Step 1: tests que fallan:**
  - crear un viaje manda la moneda del perfil por defecto;
  - cambiarla la manda;
  - el error 409 desactiva el selector con la pista.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(mobile): moneda del viaje`.

### Task 16: App: Gastos, Saldos, Liquidar y Pago registrado

**Files:**
- Create: en `apps/mobile/src/features/gastos/`, `api.ts`, `useExpenses.ts`, `ExpensesScreen.tsx`, `BalancesScreen.tsx`, `SettleScreen.tsx`, `SettledScreen.tsx`, `ExpensesCacheReset.tsx` e `index.ts`, con sus tests; las rutas `(pestanas)/gastos.tsx`, `saldos.tsx`, `liquidar.tsx` y `pagado.tsx`.
- Modify: `apps/mobile/comparar.json`, `src/maqueta/` y `es.json`.

**Interfaces:**
- Consumes: las rutas de la tarea 5.
- Produces:
  - claves `["gastos", tripId, …]`;
  - `invalidateTripExpenses(queryClient, tripId)`, que invalida resumen, lista y saldos (lo usa la tarea 17);
  - `ExpensesCacheReset` borra `["gastos"]` al cerrar sesión, como `TripsCacheReset`.
- Pantallas:
  - **Gastos (4):**
    - total;
    - «Hoy llevas»;
    - «Te deben X · Ver saldos», «Debes X · Ver saldos» o «Estás en paz»;
    - por categoría;
    - «Últimos gastos»;
    - «Añadir gasto», oculto a `viewer`;
    - el resumen manda `tz` con la zona del móvil (`Intl.DateTimeFormat().resolvedOptions().timeZone`, o `expo-localization` si en Hermes no da);
    - vacío: «Aún no hay gastos» con «Añadir gasto».
  - **Saldos (23):**
    - total del viaje, tu parte y tu saldo;
    - «Cómo liquidar», con «Marcar pagado» y «Recordar» por fila;
    - «Balance por persona», con «(ya no está)» si `active = false`;
    - la nota del boceto sobre las personas sin cuenta, cambiada a «Luis no tiene cuenta: puedes mandarle el resumen con Exportar»;
    - los pagos registrados, con «Deshacer»;
    - «Exportar resumen», que abre `Share.share({ message: text })`;
    - textos desde fuera de la deuda (spec §2.6): «Ana paga a Luis» cuando no eres ninguno.
  - **Liquidar (46):**
    - método;
    - importe, con `parseAmount` y por defecto la deuda;
    - «Marcar como pagado»;
    - «Recordar a Ana», oculto si no tiene cuenta;
    - textos según seas quien cobra («¿Cómo te ha pagado?»), quien debe («¿Cómo has pagado?») o un tercero («¿Cómo ha pagado Ana?»).
  - **Pago registrado (79):** «Ana ya no te debe nada» o «Quedan pendientes X», y «Volver a saldos» con `dismissTo`.
  - `REMINDER_TOO_SOON` sale como «Ya se lo recordaste hoy».

- [ ] **Step 1: tests que fallan** (de pantalla, con la API falsa):
  - Gastos enseña «Te deben 35,57 €» con los datos del boceto;
  - un `viewer` no ve «Añadir gasto» ni «Marcar pagado»;
  - Liquidar con 5,00 de 9,13 manda `amountMinor: 500`, y Pago registrado dice «Quedan pendientes 4,13 €»;
  - las tres variantes de texto de Liquidar;
  - Exportar llama a `Share.share` con el texto de la API;
  - «Deshacer» un pago llama al `DELETE` e invalida;
  - recordar con 429 enseña «Ya se lo recordaste hoy».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa con piezas de `@app/ui`, fiel a los bocetos.
- [ ] **Step 4:** en verde. Las 4 pantallas en `comparar.json` y `comparar` aceptable. `check:maqueta` en verde.
- [ ] **Step 5: commit:** `feat(mobile): gastos, saldos y liquidar`.

### Task 17: App: Añadir y editar gasto, Detalle, Eliminar y Ayuda

**Files:**
- Create: en `features/gastos/`, `ExpenseFormScreen.tsx`, `SplitEditor.tsx`, `ChargedAmountField.tsx`, `ExpenseDetailScreen.tsx`, `DeleteExpenseScreen.tsx` y `ExpensesHelpScreen.tsx`, con sus tests; las rutas `gasto/nuevo.tsx`, `gasto/[expenseId]/index.tsx`, `editar.tsx`, `eliminar.tsx` y `ayuda-gastos.tsx`.
- Modify: `comparar.json`, la maqueta y `es.json`.

**Interfaces:**
- Consumes:
  - `CurrencyPicker` (tarea 15);
  - `invalidateTripExpenses` (tarea 16);
  - los viajeros, de `useTravelers` de la feature `grupo`, para nombres y orden;
  - las paradas, de la feature `viajes`, para «Parada del plan».
- Produces: `ExpenseFormScreen({ tripId, expenseId?, prefill?: ReceiptReading })`. `prefill` lo usa la tarea 18.
- Reglas de la pantalla (spec §2.4 y §2.8):
  - importe con `parseAmount` y moneda con `CurrencyPicker`, por defecto la del viaje;
  - fecha y hora, por defecto ahora;
  - «Pagado por», por defecto tú;
  - «Dividir entre»:
    - `Partes iguales` enseña la parte de cada uno con `splitEqually` en el orden de los viajeros por `joinedAt`;
    - `Importes exactos` enseña un campo por persona y el aviso «Faltan 2,50 €» o «Sobran 1,00 €», y desactiva «Guardar gasto» hasta que cuadre;
  - **`ChargedAmountField`**, solo si la moneda no es la del viaje: «≈ 31,20 € al cambio del día · Cambiar». La estimación sale de la última conversión que devolvió la API para esa moneda, o «al cambio del día» sin cifra si no hay. «Cambiar» abre un campo «Lo que te cobraron (€)». Si después cambian el importe, la moneda o la fecha, se borra con el aviso «Hemos vuelto al cambio del día»;
  - `RATES_UNAVAILABLE` enseña «No hemos podido obtener el tipo de cambio. Prueba en un momento, o escribe lo que te cobraron», sin perder lo escrito;
  - al editar, las personas que ya salieron siguen en el reparto, marcadas «(ya no está)», y no se pueden añadir a otros.
- **Detalle (45):**
  - importes;
  - «5.000 ¥ · 32,10 € (importe cobrado)» con `manual`, y «5.000 ¥ · 30,76 € · 1 ¥ = 0,0062 €» con `provider`;
  - partes;
  - «Añadido por Ana · editado por Luis»;
  - Editar y Eliminar, ocultos a `viewer`;
  - sin la frase del boceto sobre quién puede editar y sin la sección Ticket.
- **Eliminar (116):** el texto del boceto con la descripción y el importe del gasto.
- **Ayuda (128):** el texto del boceto. Se entra desde un icono de ayuda en Gastos.

- [ ] **Step 1: tests que fallan:**
  - 10,00 € entre 3 enseña 3,34, 3,33 y 3,33;
  - exactos con 9,00 de 10,00 enseña «Faltan 1,00 €» y desactiva guardar;
  - con JPY sale «Cambiar», y al escribir 32,10 manda `chargedMinor: 3210`;
  - cambiar el importe tras eso borra `chargedMinor` y enseña el aviso;
  - `RATES_UNAVAILABLE` conserva los campos;
  - el detalle `manual` enseña «(importe cobrado)»;
  - eliminar llama al `DELETE`, invalida y vuelve a Gastos.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde, con las pantallas en `comparar.json`.
- [ ] **Step 5: commit:** `feat(mobile): añadir, editar, ver y eliminar gastos`.

### Task 18: App: escanear ticket, solo si `ESCANEO = sí`

Si `ESCANEO = no`, se salta: el botón «Ticket» no aparece en Añadir gasto. Se apunta en el ledger.

**Files:**
- Create: `features/gastos/ScanReceiptScreen.tsx` (y test) y la ruta `escanear.tsx`.
- Modify: `apps/mobile/package.json` (`expo-image-picker` y `expo-image-manipulator`, con `npx expo install` para la versión de SDK 58), `app.json` o `app.config` (los textos de permiso de cámara y fotos en español) y `ExpenseFormScreen` (el botón «Ticket»).

**Interfaces:**
- Consumes: `POST tickets` y `ExpenseFormScreen({ prefill })`.
- Produces:
  - la foto se reduce a 1600 px de lado mayor, en JPEG con calidad 0,7, antes de enviarla en base64;
  - si pasa de 2.000.000 caracteres, se reduce a 1200 px;
  - pantalla 144 con el resultado, «Repetir» y «Usar estos datos». Este último vuelve a Añadir gasto con `prefill`;
  - `RECEIPT_LIMIT` sale como «Has llegado al máximo de tickets de hoy. Puedes escribirlo a mano»;
  - `RECEIPT_UNREADABLE` sale como «No hemos podido leer el ticket», con «Repetir».

- [ ] **Step 1: tests que fallan** (con el picker y el manipulador simulados):
  - «Usar estos datos» rellena importe, moneda, descripción (comercio) y fecha;
  - los errores 429 y 422 enseñan sus textos;
  - nunca se guarda nada sin pulsar «Guardar gasto».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde. Pantalla en `comparar.json`.
- [ ] **Step 5: commit:** `feat(mobile): escanear ticket`.

### Task 19: App: unir una ficha sin cuenta, rol «Solo gastos» y avisos nuevos

**Files:**
- Modify:
  - `features/grupo/InvitationScreen.tsx` (y el flujo de unirse tras crear cuenta), `TravelersScreen.tsx`, `TravelersSection.tsx`, la pantalla de invitar (selector de rol), `useGroup.ts` y `api.ts`;
  - `features/notificaciones/` (textos y destino de los tipos nuevos);
  - `es.json`.

**Interfaces:**
- Consumes: las rutas de la tarea 5.
- Produces:
  - al pulsar «Unirme al viaje», si `GET …/sin-cuenta` devuelve personas, sale el paso «¿Eres alguno de estos?», con sus nombres y «No, soy nuevo»;
  - elegir uno acepta con `claimGuestId`;
  - lo mismo al volver de crear cuenta y unirse (85), antes de «Ya estás en …»;
  - viajeros: para el organizador, una fila con `claimedFromName` dice «Se unió como Luis (sin cuenta)», con «Deshacer», que pide confirmación;
  - selector de rol: Viajero, Solo gastos y Solo ver, con la ayuda «Solo gastos: ve el plan y apunta y reparte gastos»;
  - avisos:
    - `expense_added`: «Ana añadió un gasto: Cena · 60,00 €» o «Ana añadió 3 gastos», que abre Gastos;
    - `payment_reminder`: «Luis te recuerda que le debes 9,13 €», o «Marta te recuerda que debes 9,13 € a Luis» si quien lo manda no es quien cobra. Abre Saldos;
    - `guest_claimed`: «Luis se unió como Luis (sin cuenta)», que abre Viajeros.

- [ ] **Step 1: tests que fallan:**
  - con dos personas sin cuenta, el paso enseña las dos y «No, soy nuevo»;
  - elegir «Luis» manda `claimGuestId`;
  - sin personas sin cuenta no hay paso;
  - «Deshacer» solo lo ve el organizador;
  - el selector manda `spender`;
  - los tres avisos enseñan su texto y navegan a su pantalla.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(mobile): unir fichas sin cuenta, rol Solo gastos y avisos de gastos`.

### Task 20: Maestro, checklist, despliegue a staging, prueba y cierre (con el usuario)

**Files:**
- Modify:
  - `apps/mobile/e2e/viajes.yaml` (la barra del viaje);
  - `apps/mobile/e2e/gastos.yaml`, nuevo: añadir un gasto y verlo en saldos;
  - `docs/fases/fase-4-checklist.md`;
  - `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (los cambios del spec §8).

- [ ] **Step 1:** pon al día los flujos de Maestro. `lint:maestro` en verde.
- [ ] **Step 2:** aplica al spec de arquitectura los cambios del §8 del spec de la fase.
- [ ] **Step 3:** completa el checklist:
  - cada criterio del spec §7 con su evidencia (test, ejecución o pendiente del usuario);
  - la prueba de proveedores;
  - los tiempos del CI;
  - los Rulings;
  - los pendientes.
- [ ] **Step 4:** PR de `fase-4` a `main`. El CI en verde. El usuario la mergea, nunca Claude.
- [ ] **Step 5:** tras el despliegue automático a staging, la prueba de humo:
  - `GET /v1/sistema/estado`;
  - un gasto en JPY en un viaje de prueba con una cuenta de prueba, lo que confirma Frankfurter desde staging;
  - si `ESCANEO = sí`, un ticket del conjunto, lo que confirma Workers AI desde staging.
- [ ] **Step 6:** prueba en el móvil con el usuario: Expo Go contra staging con `pnpm exec expo start --tunnel` desde `apps/mobile`, recorriendo los criterios 2 a 11. Los OK del usuario van al checklist. Los fallos van a una PR de arreglos con el mismo proceso.
- [ ] **Step 7:** con el sí del usuario, la etiqueta `v0.5.0` despliega producción. Después, la prueba de humo de producción: API `/v1/sistema/estado`, web `/health`.

---

## Autorrevisión

- **Cobertura del spec:**
  - objetivo 1, tareas 1 y 2;
  - objetivo 2, tarea 14;
  - objetivos 3 y 6, tarea 16;
  - objetivos 4 y 5, tarea 17;
  - objetivo 7, tareas 6 y 11, con su parte de app en las 16 y 17;
  - objetivo 8, tareas 4, 6, 8, 10, 11, 15 y 17;
  - objetivo 9, tareas 3, 12 y 18;
  - objetivo 10, tareas 6, 7 y 19;
  - objetivo 11, tareas 7 y 19;
  - objetivo 12, tareas 7 y 11 («ya no está» y Antiguo miembro) y 16;
  - objetivo 13, tarea 17;
  - objetivo 14, tareas 13 y 19;
  - §8, tarea 20;
  - criterios §7, tarea 20, con la evidencia de cada tarea.
- **Tipos coherentes:**
  - `TripRole` incluye `spender` en las tareas 6, 7 y 11;
  - `ExpenseShare.position` y `convertedMinor` en las tareas 8, 9 y 17;
  - `chargedMinor` en las tareas 5, 11 y 17;
  - `RECEIPT_READS_PER_DAY` y `RECEIPT_MODEL` salen de la tarea 3;
  - `invalidateTripExpenses` sale de la tarea 16 y lo usa la 17.
- **Decisiones del plan que el spec deja al constructor:**
  - nombre del rol `spender`;
  - lista de 31 divisas;
  - tipo con 12 decimales y siempre cruzado desde EUR, porque Frankfurter con otra base redondea y pierde precisión con JPY;
  - fecha del tipo = día UTC de `spentAt`;
  - límite de tickets con un contador en base de datos;
  - agregador `ci` para no tocar el ruleset;
  - `(pestanas)` como grupo de rutas para la barra del viaje.
