# Fase 2 · Mis viajes: plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** una persona crea un viaje con su itinerario día a día, añade sitios buscándolos, con un pin o pegando un enlace, y durante el viaje ve el Timeline y Hoy con la hora local del destino.

**Arquitectura:**
- Dos módulos nuevos en la API: `viajes` (viajes y paradas, con tablas propias) y `lugares` (sin tablas, solo puertos y adaptadores).
- `viajes` usa `lugares` solo a través de `modules/lugares/index.ts`: zona horaria del destino y traslados entre paradas.
- `lugares` tiene cuatro puertos: `Geocoding` (Photon), `TravelTimeEstimator` (línea recta), `MapLinkResolver` (enlaces de Google y Apple Maps) y `TimeZoneLookup` (librería local).
- La lógica de fechas y horas con zona (estado del viaje, «Ahora» y «Después») vive en `@app/shared`, pura, y la usan la API y la app.
- RGPD: `viajes` registra su sección en `DataExportRegistry` y se suscribe a `identidad.AccountDeleted`.

**Stack:** lo de las fases 0 y 1, más:
- API: `@photostructure/tz-lookup` (o la librería de zona horaria más pequeña que pase la tarea 3).
- App: `react-native-maps`, `expo-location`, `react-native-gesture-handler`, `react-native-reanimated` y `react-native-draggable-flatlist`, instaladas con `npx expo install` (versiones de Expo Go SDK 58) y fijadas exactas.

**Spec:** `docs/superpowers/specs/2026-12-20-fase-2-mis-viajes-design.md` (aprobado el 2026-12-20). Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md`. Lee los dos antes de empezar.

## Restricciones globales

Siguen vigentes todas las de las fases 0 y 1 (`docs/superpowers/plans/2026-12-19-fase-1-cuenta.md`, «Restricciones globales»): coste cero; solo la cuenta `Jerreramarcia`; autor `Jota <jerreramarcia@gmail.com>`; Claude no hace merge; identificadores en inglés y módulos y esquemas en español; TypeScript estricto; versiones exactas; nada nativo que no traiga Expo Go; `application` no importa `@app/contracts`; ni correos ni tokens en logs.

Además:
- **Sin pasos del usuario:** ningún proveedor que pida cuenta, clave o tarjeta.
- **Nadie fuera de `apps/api/src/modules/lugares/infrastructure/photon/` conoce Photon** (URL, formato de respuesta, parámetros). La app nunca habla con Photon.
- **La ubicación de la persona nunca se guarda ni va a logs, a Sentry ni a mensajes de error.** La ruta de traslado no registra sus parámetros.
- **«Ahora», «Hoy» y el estado del viaje usan la zona horaria del viaje, nunca la del teléfono ni la del Worker.**
- Prefijos de rutas: `/v1/viajes/*` y `/v1/lugares/*`, todas privadas (`Authorization: Bearer`, detrás de `requireProfile`).
- Viaje: `name` de 1 a 80 caracteres (con `trim`); `startDate ≤ endDate`; como mucho **90 días** (N = días entre fechas + 1). Fechas `YYYY-MM-DD`, horas `HH:mm` (24 h).
- Parada: `placeName` de 1 a 120; `placeAddress` hasta 200 o null; `durationMinutes` de 1 a 1440 o null; `notes` hasta 1000 o null; coste aproximado `{ amountMinor: entero ≥ 0 y ≤ 100000000, currency }` o null, con `currency` en `CurrencySchema` (`EUR`, `USD`, `GBP`, `JPY`).
- `Money` en unidades menores según la divisa: `EUR`, `USD` y `GBP` con 2 decimales, `JPY` con 0.
- Estimador de línea recta: Haversine × **1,3** a **4,8 km/h**, a pie, minutos redondeados hacia arriba y como mínimo **1**. La app muestra solo la distancia por encima de **3 km** en el Timeline; Hoy usa siempre los minutos.
- Photon: `lang=default`; `User-Agent` genérico `TravelTrovel/<versión de la API>`; timeout **4 s**; URL base en la variable `PHOTON_URL` (`https://photon.komoot.io`).
- Enlaces que se siguen: solo `maps.app.goo.gl`, `goo.gl` (ruta `/maps…`), `www.google.com`/`google.com` y `maps.google.com` (rutas `/maps…`), y `maps.apple.com`; como mucho **3** redirecciones, y cada salto tiene que seguir en esa lista.
- Búsquedas: la app espera **300 ms** tras la última tecla y **3** caracteres; la API limita `buscar`, `inverso` y `enlace` a **30 por 60 s por perfil** (binding nuevo `RATE_LIMIT_30`, namespaces `1003`, `2003` y `3003`).
- Atribución visible donde haya resultados de búsqueda: «© OpenStreetMap» y «Búsqueda: Photon».
- Códigos de error nuevos, que se añaden a `ERROR_CODES`:
  - `TRIP_DAYS_HAVE_STOPS` (409), con `details.days: number[]`;
  - `ID_CONFLICT` (409);
  - `PLACES_UNAVAILABLE` (503);
  - `PLACE_LINK_UNRECOGNIZED` (400).
- `ErrorResponseSchema` gana `error.details` opcional (`Record<string, unknown>`): cambio compatible.
- Etiqueta de la fase: `v0.3.0`.

## Foco de revisión

1. **El teléfono está en otra zona horaria, o el destino cambia de horario de verano o de día.**
   - Un viaje a Tokio (`Asia/Tokyo`) del 14 al 17 de octubre, con el reloj en `2026-10-13T16:30:00Z` (en Madrid, 13 oct; en Tokio, 14 oct 01:30) está **En curso, día 1**.
   - El estado y «Ahora» se calculan con la zona del viaje en el cambio de hora (`Europe/Lisbon`, 25 oct 2026).
   - Tareas 1, 5 y 10.
2. **Se arrastra una parada con hora adonde su hora no encaja**, o a otro día, o junto a otra con la misma hora.
   - Si no encaja, pierde la hora y se queda donde cayó; si encaja (incluida la misma hora que la vecina), la conserva.
   - Tarea 7.
3. **Se acortan las fechas de un viaje con paradas en los días que sobran.**
   - 409 `TRIP_DAYS_HAVE_STOPS` con `details.days` y nada cambia; mover el viaje sin perder días no toca las paradas.
   - Tarea 6.
4. **Photon no responde, tarda, devuelve 429 o algo raro; un enlace corto redirige fuera de la lista o en bucle.**
   - 503 `PLACES_UNAVAILABLE` en el primer caso, nunca 500; `PLACE_LINK_UNRECOGNIZED` en el segundo, sin pedir la URL de fuera.
   - Tarea 4.
5. **Un viaje ajeno, o una parada que pertenece a otro viaje.**
   - 404 `NOT_FOUND`, igual que si no existiera, en todas las rutas de `viajes`.
   - Tareas 6 y 7.

---

## Estructura de archivos

```
packages/shared/src/
  money.ts                    # Money, MINOR_UNITS, sumByCurrency
  zoned-time.ts               # nowInZone, addDays, daysBetween, tripStatus, dayNumberOn, nowAndNext
packages/contracts/src/
  viajes.ts  lugares.ts       # esquemas y rutas OpenAPI
  errors.ts                   # + códigos y details opcional
apps/api/src/modules/lugares/
  domain/place.ts             # Place, Coordinates, TravelEstimate
  application/ports.ts        # Geocoding, TravelTimeEstimator, MapLinkResolver, TimeZoneLookup
  application/*.contract.ts   # baterías de contrato de Geocoding y TravelTimeEstimator
  infrastructure/straight-line-estimator.ts
  infrastructure/tz-lookup.ts
  infrastructure/in-memory-geocoding.ts
  infrastructure/photon/      # PhotonGeocoding + fixtures/*.json
  infrastructure/map-links.ts # LinkMapResolver
  http/routes.ts              # /v1/lugares/*
  index.ts
apps/api/src/modules/viajes/
  domain/trip.ts  domain/stop-order.ts
  application/trip-repository.ts  trip-repository.contract.ts  trip-use-cases.ts  stop-use-cases.ts
  infrastructure/schema.ts  drizzle-trip-repository.ts  in-memory-trip-repository.ts
  http/routes.ts
  index.ts
apps/mobile/src/features/viajes/   # api, hooks, pantallas y componentes
apps/mobile/src/features/sistema/  # + estados genéricos (Error, Éxito, Cargando, Sin conexión)
apps/mobile/app/(tabs)/mis-viajes.tsx
apps/mobile/app/viajes/…           # ver tarea 8
```

---

### Task 1: Núcleo compartido: `Money` y horas con zona

**Files:**
- Create: `packages/shared/src/money.ts`, `packages/shared/src/zoned-time.ts` y sus tests
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Produces:
  - `type Money = { amountMinor: number; currency: "EUR" | "USD" | "GBP" | "JPY" }`; `MINOR_UNITS: Record<Money["currency"], number>`; `sumByCurrency(items: (Money | null)[]): Money[]` (una entrada por divisa, en orden de primera aparición, sin nulls).
  - `nowInZone(timeZone: string, now: Date): { date: string; time: string }` (`YYYY-MM-DD`, `HH:mm`), con `Intl.DateTimeFormat` (funciona en Workers y en Hermes).
  - `addDays(date: string, days: number): string`; `daysBetween(from: string, to: string): number`.
  - `tripStatus(trip: { startDate: string; endDate: string }, today: string): "upcoming" | "ongoing" | "past"`.
  - `dayNumberOn(trip: { startDate: string; endDate: string }, today: string): number | null` (1..N si está dentro).
  - `nowAndNext(stops: { id: string; startTime: string | null; durationMinutes: number | null }[], time: string): { nowId: string | null; nextId: string | null }`: las paradas vienen en su orden; «Ahora» según la regla del spec §7.5 (de su hora a hora + duración; sin duración, hasta la siguiente parada con hora o fin del día; las sin hora nunca); «Después» = la primera parada con hora cuya hora es > `time`.
  - `minutesUntil(from: string, to: string): number` entre dos `HH:mm` del mismo día.

- [ ] **Step 1: tests que fallan.**
  - `nowInZone("Asia/Tokyo", new Date("2026-10-13T16:30:00Z"))` → `{ date: "2026-10-14", time: "01:30" }`; `nowInZone("Europe/Madrid", …mismo)` → `{ date: "2026-10-13", time: "18:30" }`.
  - `nowInZone("Europe/Lisbon", new Date("2026-10-25T00:30:00Z"))` → `"01:30"` y `new Date("2026-10-25T01:30:00Z")` → `"01:30"` (cambio de hora).
  - `tripStatus({startDate:"2026-10-14",endDate:"2026-10-17"}, "2026-10-13")` → `"upcoming"`; `"2026-10-14"` y `"2026-10-17"` → `"ongoing"`; `"2026-10-18"` → `"past"`.
  - `dayNumberOn(…, "2026-10-16")` → `3`; fuera → `null`. `daysBetween("2026-02-27","2026-03-01")` → `2`.
  - `nowAndNext` con `[A 09:00 60 min, B sin hora, C 11:00 sin duración, D 14:00]`: a las `09:30` → `{nowId:A, nextId:C}`; a las `10:15` → `{nowId:null, nextId:C}`; a las `12:00` → `{nowId:C, nextId:D}`; a las `08:00` → `{nowId:null, nextId:A}`; a las `15:00` → `{nowId:D, nextId:null}`.
  - `sumByCurrency([{amountMinor:600,currency:"EUR"}, null, {amountMinor:3000,currency:"JPY"}, {amountMinor:1800,currency:"EUR"}])` → `[{2400,EUR},{3000,JPY}]`.
- [ ] **Step 2:** comprueba que fallan: `pnpm --filter @app/shared test`.
- [ ] **Step 3:** implementa. Las fechas `YYYY-MM-DD` se operan en UTC a mediodía para no depender de la zona del proceso.
- [ ] **Step 4:** en verde, más `pnpm typecheck` en todo el monorepo.
- [ ] **Step 5: commit:** `feat(shared): Money y horas con zona horaria`.

### Task 2: Contratos de `viajes` y `lugares`

**Files:**
- Create: `packages/contracts/src/viajes.ts`, `packages/contracts/src/lugares.ts` y sus tests
- Modify: `packages/contracts/src/errors.ts`, `packages/contracts/src/index.ts`, `packages/contracts/src/schemas.ts` (si hace falta `MoneySchema`)

**Interfaces:**
- Consumes: `CurrencySchema`, `ErrorResponseSchema`, el patrón `createRoute` de `perfil.ts`.
- Produces (esquemas OpenAPI con nombre):
  - `PlaceSchema`: `{ name, address: string|null, lat, lng, source: "search"|"map"|"link", ref: string|null }`; lat en [-90, 90], lng en [-180, 180].
  - `TravelSchema`: `{ distanceMeters: int ≥ 0, minutes: int ≥ 1, mode: "walk", estimator: string }`.
  - `StopSchema`: `{ id, dayNumber, position, place: PlaceSchema, startTime: string|null, durationMinutes, estimatedCost: MoneySchema|null, notes, travelFromPrevious: TravelSchema|null }`.
  - `TripSummarySchema`: `{ id, name, destination: PlaceSchema, timeZone, startDate, endDate, status: "upcoming"|"ongoing"|"past", archived: boolean, dayCount, stopCount }`.
  - `TripSchema`: `TripSummarySchema` + `days: { dayNumber, date, stops: StopSchema[] }[]`.
  - `TripCreateSchema`: `{ id?: uuid, name, destination: PlaceSchema, startDate, endDate }`; `TripPatchSchema`: parcial de `name`, `destination`, `startDate`, `endDate`.
  - `StopCreateSchema`: `{ id?: uuid, dayNumber, place, startTime?, durationMinutes?, estimatedCost?, notes? }`; `StopPatchSchema`: parcial de los mismos sin `id` ni `dayNumber`; `StopMoveSchema`: `{ dayNumber, index: int ≥ 0 }`.
  - Rutas `viajes`: `GET /v1/viajes` → `{ trips: TripSummary[] }`; `POST /v1/viajes` → 201 `Trip` (200 si ya existía, mismo dueño); `GET|PATCH|DELETE /v1/viajes/{tripId}` (→ `Trip`, `Trip`, 204); `POST /v1/viajes/{tripId}/archivar` y `/reabrir` → `Trip`; `POST /v1/viajes/{tripId}/paradas` → 201 `Trip`; `PATCH|DELETE /v1/viajes/{tripId}/paradas/{stopId}` → `Trip`; `POST /v1/viajes/{tripId}/paradas/{stopId}/mover` → `Trip`. Las operaciones de paradas devuelven el `Trip` entero para que la app no tenga que recalcular nada.
  - Rutas `lugares`: `GET /v1/lugares/buscar?q&lat?&lng?&limit?` (q de 3 a 200, limit 1..10, por defecto 8) → `{ places: Place[] }`; `GET /v1/lugares/inverso?lat&lng` → `{ place: Place }`; `POST /v1/lugares/enlace` `{ text: 1..2000 }` → `{ place: Place }`; `GET /v1/lugares/traslado?fromLat&fromLng&toLat&toLng` → `TravelSchema`.
  - Los 4 códigos de error de las Restricciones globales y `details` opcional.

- [ ] **Step 1: tests que fallan.** `TripCreateSchema` rechaza `name: "   "`, `startDate: "2026-02-30"` y `endDate` anterior a `startDate` (refine); `StopCreateSchema` rechaza `startTime: "24:00"`, `durationMinutes: 0` y `estimatedCost: { amountMinor: 1.5, … }`; `PlaceSchema` rechaza `lat: 91`. La regla de 90 días va en el dominio (tarea 5), no aquí.
- [ ] **Step 2:** fallan. **Step 3:** implementa y regenera el OpenAPI con `pnpm --filter @app/api contracts:generate`. **Step 4:** en verde, sin deriva de OpenAPI.
- [ ] **Step 5: commit:** `feat(contracts): viajes y lugares`.

### Task 3: `lugares`: puertos, estimador de línea recta y zona horaria

**Files:**
- Create: `apps/api/src/modules/lugares/domain/place.ts`, `application/ports.ts`, `application/geocoding.contract.ts`, `application/travel-time-estimator.contract.ts`, `infrastructure/straight-line-estimator.ts`, `infrastructure/tz-lookup.ts`, `infrastructure/in-memory-geocoding.ts`, `index.ts` y tests
- Modify: `apps/api/package.json` (dependencia de zona horaria)

**Interfaces:**
- Produces (tipos propios, sin `@app/contracts`):
  - `type Coordinates = { lat: number; lng: number }`; `type Place = Coordinates & { name: string; address: string | null; source: "search" | "map" | "link"; ref: string | null }`; `type TravelEstimate = { distanceMeters: number; minutes: number; mode: "walk"; estimator: string }`.
  - `interface Geocoding { search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]>; reverse(at: Coordinates): Promise<Place | null> }`; los fallos del proveedor lanzan `PlacesUnavailableError`.
  - `interface TravelTimeEstimator { estimate(from: Coordinates, to: Coordinates): Promise<TravelEstimate> }`.
  - `interface MapLinkResolver { resolve(text: string): Promise<Place | null> }`.
  - `interface TimeZoneLookup { zoneAt(at: Coordinates): string }`.
  - `StraightLineEstimator` (nombre `"straight-line"`), `LocalTimeZoneLookup`, `InMemoryGeocoding` (sitios precargados; búsqueda por subcadena sin tildes).
  - `describeGeocodingContract(make)` y `describeTravelTimeEstimatorContract(make)`.
  - `index.ts` exporta tipos, puertos y adaptadores, que es lo único que `viajes` y `main.ts` pueden importar.

- [ ] **Step 1: tests que fallan.**
  - Estimador: de Puerta del Sol (40.41690, -3.70345) a Plaza Mayor (40.41553, -3.70742) → distancia ≈ 1,3 × Haversine (±1 m) y `minutes` = `ceil(distancia / (4800/60))`; mismo punto → `{ distanceMeters: 0, minutes: 1 }`.
  - Contrato del estimador: minutos ≥ 1, distancia ≥ 0, simétrico.
  - Zona: Kioto (35.0116, 135.7681) → `Asia/Tokyo`; Lisboa (38.7223, -9.1393) → `Europe/Lisbon`; mitad del Atlántico (30, -40) → una zona `Etc/…` válida para `Intl`.
  - Contrato de `Geocoding` con `InMemoryGeocoding`: `search` respeta `limit`, devuelve `source: "search"`, y una consulta sin resultados → `[]`.
- [ ] **Step 2:** fallan. **Step 3:** implementa.
- [ ] **Step 4:** en verde; además `pnpm --filter @app/api exec wrangler deploy --dry-run --outdir dist-check` y comprueba que el bundle comprimido sigue muy por debajo de 3 MB (anota el tamaño en el informe).
- [ ] **Step 5: commit:** `feat(lugares): puertos, traslados en línea recta y zona horaria`.

### Task 4: `lugares`: Photon, enlaces de mapas y rutas

**Files:**
- Create: `apps/api/src/modules/lugares/infrastructure/photon/photon-geocoding.ts`, `photon/fixtures/*.json`, `infrastructure/map-links.ts`, `http/routes.ts` y tests; `apps/api/src/scripts/smoke-photon.ts`
- Modify: `apps/api/src/platform/config.ts` (`PHOTON_URL`), `apps/api/wrangler.jsonc` (`PHOTON_URL` y `RATE_LIMIT_30` en los tres entornos), `apps/api/src/main.ts` (`RATE_LIMIT_BINDINGS` + composición), `apps/api/src/app.ts`, `apps/api/src/rate-limit-policies.test.ts`, `apps/api/package.json` (`smoke:photon`), `.dev.vars.example` o equivalente

**Interfaces:**
- Consumes: puertos de la tarea 3; `requireAuth`, `requireProfile`, `RateLimiter`; contrato de la tarea 2.
- Produces:
  - `new PhotonGeocoding({ baseUrl, fetch, userAgent, timeoutMs })`: `GET {baseUrl}/api?q&limit&lang=default[&lat&lon]` y `GET {baseUrl}/reverse?lat&lon&lang=default`. De cada feature GeoJSON: `name` (o calle + número si no hay), `address` = calle y número, ciudad y país unidos por «, » (null si nada), coordenadas de `geometry.coordinates` `[lon, lat]`, `ref` = `"osm:<osm_type>:<osm_id>"`. Respuesta no 2xx, timeout, JSON inválido → `PlacesUnavailableError`.
  - `new LinkMapResolver({ fetch, geocoding })`: reglas del spec §7.3 y de las Restricciones globales; redirecciones con `redirect: "manual"`; texto que no es URL → `geocoding.search(text, { limit: 1 })[0] ?? null` con `source: "link"`.
  - `LUGARES_RATE_POLICIES = { placesPerProfile: { limit: 30, windowSeconds: 60 } }`, clave `lugares:<profileId>`.
  - `registerLugaresRoutes(app, { geocoding, links, estimator, rateLimiter })`; `buscar` pasa `near` si llegan `lat` y `lng`; `traslado` no tiene límite ni log de parámetros.
  - `PlacesUnavailableError` → 503 `PLACES_UNAVAILABLE`; `resolve` → null → 400 `PLACE_LINK_UNRECOGNIZED`.

- [ ] **Step 1: graba los fixtures.** Con `curl` contra `https://photon.komoot.io`: `api?q=fushimi%20inari&limit=3&lang=default`, `api?q=zzzzqqqq&limit=3&lang=default` y `reverse?lat=34.9671&lon=135.7727&lang=default`. Guarda las respuestas tal cual en `photon/fixtures/`. Para los enlaces, escribe a mano los ejemplos de la lista del Step 2.
- [ ] **Step 2: tests que fallan.**
  - Contrato de `Geocoding` también con `PhotonGeocoding` sobre un `fetch` falso que sirve los fixtures.
  - Fixture de Fushimi → el primer sitio se llama `Fushimi Inari Taisha` (o el nombre que traiga el fixture), con lat ≈ 34.967 y `ref` que empieza por `osm:`.
  - `fetch` que no responde en 4 s, 429 y `"<html>"` → `PlacesUnavailableError`.
  - Enlaces → sitio con coordenadas: `https://www.google.com/maps/place/Fushimi+Inari+Taisha/@34.9671,135.7727,17z` → (34.9671, 135.7727) y nombre `Fushimi Inari Taisha`; `https://www.google.com/maps/search/?api=1&query=34.9671,135.7727`; `https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari`; un enlace con `!3d34.9671!4d135.7727`.
  - Enlace corto `https://maps.app.goo.gl/abc` que redirige (302) a una URL de Google con `@lat,lng` → resuelto; que redirige a `https://evil.example/` → `null` **sin** que el `fetch` falso reciba la petición a `evil.example`; 4 redirecciones seguidas → `null`.
  - `https://maps.apple.com/?address=Rua%20Augusta%2C%20Lisboa` sin coordenadas → busca con `geocoding`.
  - Rutas: sin token → 401; la búsqueda 31 de un perfil en 60 s → 429 y la de otro perfil → 200; Photon caído → 503 `PLACES_UNAVAILABLE`; texto no reconocido → 400 `PLACE_LINK_UNRECOGNIZED`.
  - El test de políticas comprueba también `LUGARES_RATE_POLICIES` contra `RATE_LIMIT_BINDINGS`.
- [ ] **Step 3:** fallan. **Step 4:** implementa. `smoke:photon` hace una búsqueda real e imprime cuántos resultados hay; no corre en el CI.
- [ ] **Step 5:** en verde (`test`, `typecheck`, `lint`, `boundaries`). **Step 6: commit:** `feat(lugares): Photon, enlaces de mapas y rutas`.

### Task 5: `viajes`: dominio, datos y repositorio

**Files:**
- Create: `apps/api/src/modules/viajes/domain/trip.ts`, `application/trip-repository.ts`, `application/trip-repository.contract.ts`, `infrastructure/schema.ts`, `infrastructure/drizzle-trip-repository.ts`, `infrastructure/in-memory-trip-repository.ts`, tests y la migración de Drizzle
- Modify: `apps/api/drizzle.config.ts` (`schemaFilter` + `viajes`)

**Interfaces:**
- Consumes: `Place`, `TravelEstimate` (tarea 3); `Money`, `daysBetween` (tarea 1); `uuidv7`.
- Produces:
  - Tablas del esquema `viajes`, como en el spec §7.2: `trips` (`id uuid pk`, `owner_profile_id uuid not null` con índice, `name`, `destination_name`, `destination_address`, `destination_lat double precision`, `destination_lng double precision`, `destination_source`, `destination_ref`, `time_zone`, `start_date date`, `end_date date`, `archived_at timestamptz`, `created_at`, `updated_at`) y `stops` (`id uuid pk`, `trip_id uuid not null references trips on delete cascade`, `day_number int`, `position int`, `place_name`, `place_address`, `lat`, `lng`, `place_source`, `place_ref`, `start_time time`, `duration_minutes int`, `estimated_cost_minor bigint`, `estimated_cost_currency text`, `notes`, `travel_distance_m int`, `travel_minutes int`, `travel_mode text`, `travel_estimator text`, `created_at`, `updated_at`), con `check` de coste (los dos o ninguno) e índice único (`trip_id`, `day_number`, `position`) diferible.
  - Dominio: `type Trip`, `type Stop` (como el contrato, con `estimatedCost: Money | null`, `travelFromPrevious: TravelEstimate | null`); `validateTripDates(start, end): void` (lanza `DomainError` 400 `INVALID_REQUEST` si `end < start` o más de 90 días); `MAX_TRIP_DAYS = 90`.
  - `interface TripRepository`: `findById(id)`, `listByOwner(ownerProfileId)`, `insert(trip)`, `update(trip)`, `delete(id)`, `deleteByOwner(ownerProfileId): Promise<number>`, `getStops(tripId)`, `replaceDayStops(tripId, dayNumbers: number[], stops: Stop[])` (sustituye de forma atómica las paradas de esos días), `withTransaction(fn)`.
  - `describeTripRepositoryContract(make)`, que pasan los dos adaptadores.

- [ ] **Step 1: tests que fallan.** Contrato del repositorio: insertar y leer un viaje con destino y zona; `listByOwner` no devuelve viajes de otro dueño; `replaceDayStops` de los días 1 y 2 deja el día 3 intacto y conserva `position` 0..n-1; borrar un viaje borra sus paradas; `deleteByOwner` devuelve cuántos borró; coste con `JPY` se guarda y se lee igual. Dominio: 1 al 90 de días válido, 91 → error.
- [ ] **Step 2:** fallan (`test` y `test:int`). **Step 3:** implementa y genera la migración (`pnpm --filter @app/api db:generate`).
- [ ] **Step 4:** en verde, sin deriva de migraciones. **Step 5: commit:** `feat(viajes): datos y repositorio de viajes y paradas`.

### Task 6: `viajes`: casos de uso de viajes, rutas y RGPD

**Files:**
- Create: `apps/api/src/modules/viajes/application/trip-use-cases.ts`, `application/access.ts`, `http/routes.ts`, `index.ts` y tests
- Modify: `apps/api/src/app.ts`, `apps/api/src/main.ts` (composición con `DrizzleTripRepository`)

**Interfaces:**
- Consumes: tarea 5; `TimeZoneLookup` (tarea 3, vía `modules/lugares/index.ts`); `nowInZone`, `tripStatus` (tarea 1); `requireProfile`, `currentProfile`; `EventBus`; `DataExportRegistry`.
- Produces:
  - `canAccessTrip(trip: Trip, profileId: string): boolean` en `access.ts` (en esta fase, `trip.ownerProfileId === profileId`); todos los casos de uso la usan y responden `DomainError` 404 `NOT_FOUND` si es `false`.
  - Casos de uso: `createTrip`, `listTrips`, `getTrip`, `updateTrip`, `archiveTrip`, `reopenTrip`, `deleteTrip`, cada uno con `(deps: { repo, timeZones, now }, profileId, …)`.
    - `createTrip` con `id` existente: mismo dueño → devuelve el existente (la ruta responde 200); otro dueño → 409 `ID_CONFLICT`.
    - `updateTrip` que acorta: si algún día > N nuevo tiene paradas → 409 `TRIP_DAYS_HAVE_STOPS` con `details.days` ordenados; si cambia el destino → recalcula `timeZone`.
    - Estado con `tripStatus(trip, nowInZone(trip.timeZone, now()).date)`.
  - `registerViajesRoutes(app, deps)`; `TripSchema.days[].date` = `addDays(startDate, dayNumber - 1)`.
  - Sección de exportación `"viajes"`: `{ trips: Trip[] }` con sus paradas; suscripción a `identidad.AccountDeleted` → `repo.deleteByOwner(profileId)`.

- [ ] **Step 1: tests que fallan** (rutas con repositorio en memoria y reloj fijo, más integración con Postgres):
  - Crear a Kioto (35.0116, 135.7681) → `timeZone: "Asia/Tokyo"`, `dayCount: 4` del 14 al 17 de octubre.
  - Reloj `2026-10-13T16:30:00Z` → `status: "ongoing"` (Foco 1).
  - Repetir el `POST` con el mismo `id` → 200 y un único viaje; el mismo `id` desde otro perfil → 409 `ID_CONFLICT`.
  - Acortar del 14–17 al 14–15 con una parada el día 4 → 409, `details.days: [4]`, y el viaje no cambia; mover a 20–23 (mismos 4 días) → 200 y la parada sigue en el día 4 (Foco 3).
  - `GET`, `PATCH`, `archivar` y `DELETE` de un viaje de otro perfil → 404 (Foco 5).
  - Archivar → `archived: true`; reabrir → `false`; `DELETE` → 204 y luego 404.
  - La exportación de datos incluye `viajes.trips` con sus paradas; publicar `AccountDeleted` borra los viajes de ese perfil y no los de otro.
- [ ] **Step 2:** fallan. **Step 3:** implementa. **Step 4:** en verde (`test`, `test:int`, `boundaries`).
- [ ] **Step 5: commit:** `feat(viajes): crear, editar, archivar y eliminar viajes`.

### Task 7: `viajes`: paradas, orden y traslados

**Files:**
- Create: `apps/api/src/modules/viajes/domain/stop-order.ts`, `application/stop-use-cases.ts` y tests
- Modify: `apps/api/src/modules/viajes/http/routes.ts`, `apps/api/src/modules/viajes/index.ts`, `apps/api/src/app.ts` y `main.ts` (inyectar el estimador)

**Interfaces:**
- Consumes: tareas 5 y 6; `TravelTimeEstimator` vía `modules/lugares/index.ts`.
- Produces:
  - `stop-order.ts`, puro:
    - `insertByTime(day: Stop[], stop: Stop): Stop[]`: sin hora → al final; con hora → justo antes de la primera parada con hora mayor que la suya, o al final si no hay.
    - `moveStop(day: Stop[], stop: Stop, index: number): Stop[]`: lo coloca en `index`; si tiene hora y la parada con hora anterior tiene hora mayor, o la siguiente con hora tiene hora menor, le pone `startTime: null`. Las horas iguales encajan.
    - `renumber(day: Stop[]): Stop[]` (`position` 0..n-1).
  - `withTravel(day: Stop[], estimator): Promise<Stop[]>`: primera parada sin traslado; cada siguiente con `estimate(anterior, actual)`.
  - Casos de uso: `addStop`, `updateStop` (cambiar `startTime` recoloca con `insertByTime`; cambiar `place` recalcula traslados), `deleteStop`, `moveStopTo(tripId, stopId, { dayNumber, index })` (mismo día u otro; recalcula los dos días). Todos en una transacción y con `replaceDayStops`.
  - `dayNumber` fuera de 1..N → 400 `INVALID_REQUEST`; `stopId` de otro viaje → 404.

- [ ] **Step 1: tests que fallan.**
  - Día `[A 09:00, B 11:00, C sin hora, D 17:00]`: mover D al índice 0 → D pierde la hora y queda primera (Foco 2); mover B al índice 2 (detrás de C) → conserva `11:00`; mover A detrás de D → A pierde la hora.
  - Mover una parada de `11:00` entre dos de `11:00` y `12:00` → la conserva.
  - Mover D al día 2 `[E 08:00]` en el índice 0 → D pierde la hora en el día 2; el día 1 queda `[A, B, C]` renumerado y con los traslados recalculados.
  - Poner `startTime: "10:00"` a C → se coloca entre A y B.
  - Añadir sin hora → al final; con `13:00` → entre B y D.
  - Traslados: la primera parada de cada día tiene `travelFromPrevious: null`; el resto, `estimator: "straight-line"`.
  - Parada de otro viaje en la ruta de este viaje → 404; `dayNumber: 5` en un viaje de 4 días → 400.
- [ ] **Step 2:** fallan. **Step 3:** implementa. **Step 4:** en verde (`test`, `test:int`).
- [ ] **Step 5: commit:** `feat(viajes): paradas, orden por hora y traslados`.

### Task 8: App: Mis viajes, crear, ficha, archivar y eliminar

**Files:**
- Create: `apps/mobile/src/features/viajes/api.ts`, `useTrips.ts`, `TripsListScreen.tsx`, `TripsEmptyState.tsx`, `NewTripScreen.tsx`, `TripFormScreen.tsx`, `TripDetailsScreen.tsx`, `ArchiveTripScreen.tsx`, `DeleteTripScreen.tsx`, `TripArchivedScreen.tsx`, `TripDeletedScreen.tsx`, `DestinationPicker.tsx` y sus tests; `apps/mobile/src/features/sistema/StateScreen.tsx` (error, éxito, cargando, sin conexión)
- Create (rutas): `apps/mobile/app/viajes/_layout.tsx`, `nuevo.tsx`, `crear.tsx`, `eliminado.tsx`, `[tripId]/ficha.tsx`, `[tripId]/editar.tsx`, `[tripId]/archivar.tsx`, `[tripId]/archivado.tsx`, `[tripId]/eliminar.tsx`
- Modify: `apps/mobile/app/(tabs)/mis-viajes.tsx`, `apps/mobile/src/locales/es.json` y `en.json`, `apps/mobile/package.json`

**Interfaces:**
- Consumes: rutas de las tareas 2, 4 y 6 vía el cliente tipado autenticado (`src/lib/api.ts`); `nowInZone`, `tripStatus`, `dayNumberOn`, `daysBetween` (tarea 1).
- Produces: hooks `useTrips()`, `useTrip(tripId)`, `useCreateTrip()`, `useUpdateTrip(tripId)`, `useArchiveTrip`, `useReopenTrip`, `useDeleteTrip`, con claves de React Query `["viajes"]` y `["viajes", tripId]`; las mutaciones guardan el `Trip` devuelto en la caché. `useSearchPlaces(query, near?)` con la espera de 300 ms y 3 caracteres. `DestinationPicker` lo reutiliza la tarea 9.

- [ ] **Step 1:** instala las dependencias de la app de una vez con `npx expo install react-native-maps expo-location react-native-gesture-handler react-native-reanimated react-native-draggable-flatlist`, fija las versiones exactas y aplica la configuración que pida Expo SDK 58 (plugin de Babel de Reanimated o Worklets). Comprueba que `pnpm --filter @app/mobile start` arranca sin errores de módulos.
- [ ] **Step 2: tests que fallan.**
  - Sin viajes → pantalla de primera vez con «Añadir un viaje» (y sin «Planificar un viaje»).
  - Con un viaje en curso, uno próximo y uno pasado → En curso primero, luego el próximo con «Faltan N días» y el pasado en la pestaña Pasados; los archivados solo en Archivados.
  - Nuevo viaje solo enseña «Añadir mi propio viaje».
  - Formulario: nombre vacío y fin antes de inicio → errores en los campos; destino obligatorio, elegido con `DestinationPicker`, que muestra «© OpenStreetMap · Búsqueda: Photon».
  - Editar y acortar con 409 `TRIP_DAYS_HAVE_STOPS` → mensaje que nombra los días de `details.days`.
  - Ficha: Editar, Archivar y Eliminar, sin viajeros. Eliminar exige marcar «Entiendo que no se puede recuperar». Archivado → «Deshacer» reabre.
  - 503 o sin red → `StateScreen` con «Reintentar».
- [ ] **Step 3:** fallan. **Step 4:** implementa con los textos de los bocetos 16, 17, 40, 44, 69, 71, 76 y 78 (sin las partes de otras fases, spec §2).
- [ ] **Step 5:** en verde (`test`, `typecheck`, `lint`). **Step 6: commit:** `feat(mobile): Mis viajes, crear, ficha, archivar y eliminar`.

### Task 9: App: itinerario, añadir sitio y tarjeta de parada

**Files:**
- Create: `apps/mobile/src/features/viajes/ItineraryScreen.tsx` (lectura, boceto 96), `ItineraryEditScreen.tsx` (52), `AddPlaceScreen.tsx` (20), `MapPickScreen.tsx` (106), `PasteLinkScreen.tsx` (107), `StopCardScreen.tsx` (1), `StopForm.tsx`, `openInMaps.ts` y tests
- Create (rutas): `apps/mobile/app/viajes/[tripId]/index.tsx`, `itinerario.tsx`, `sitio.tsx`, `sitio-mapa.tsx`, `sitio-enlace.tsx`, `parada/[stopId].tsx`
- Modify: `apps/mobile/src/features/viajes/api.ts` y `useTrips.ts`, locales

**Interfaces:**
- Consumes: tarea 8; rutas de paradas (tarea 7) y de lugares (tarea 4).
- Produces: hooks `useAddStop(tripId)`, `useUpdateStop`, `useDeleteStop`, `useMoveStop`; `openInMaps(place: { name; lat; lng }): Promise<void>` (iOS `maps.apple.com/?ll=lat,lng&q=nombre`, Android `geo:lat,lng?q=lat,lng(nombre)`); `formatTravel(t: { distanceMeters; minutes }): string` («≈ 1,2 km · 15 min a pie», solo «≈ 5,4 km» por encima de 3 km); `formatMoney(m: Money): string` propio, sin `Intl` (formato español fijo: decimales según `MINOR_UNITS` con coma, sin `,00`, y símbolo detrás: `€`, `US# Fase 2 · Mis viajes: plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** una persona crea un viaje con su itinerario día a día, añade sitios buscándolos, con un pin o pegando un enlace, y durante el viaje ve el Timeline y Hoy con la hora local del destino.

**Arquitectura:**
- Dos módulos nuevos en la API: `viajes` (viajes y paradas, con tablas propias) y `lugares` (sin tablas, solo puertos y adaptadores).
- `viajes` usa `lugares` solo a través de `modules/lugares/index.ts`: zona horaria del destino y traslados entre paradas.
- `lugares` tiene cuatro puertos: `Geocoding` (Photon), `TravelTimeEstimator` (línea recta), `MapLinkResolver` (enlaces de Google y Apple Maps) y `TimeZoneLookup` (librería local).
- La lógica de fechas y horas con zona (estado del viaje, «Ahora» y «Después») vive en `@app/shared`, pura, y la usan la API y la app.
- RGPD: `viajes` registra su sección en `DataExportRegistry` y se suscribe a `identidad.AccountDeleted`.

**Stack:** lo de las fases 0 y 1, más:
- API: `@photostructure/tz-lookup` (o la librería de zona horaria más pequeña que pase la tarea 3).
- App: `react-native-maps`, `expo-location`, `react-native-gesture-handler`, `react-native-reanimated` y `react-native-draggable-flatlist`, instaladas con `npx expo install` (versiones de Expo Go SDK 58) y fijadas exactas.

**Spec:** `docs/superpowers/specs/2026-12-20-fase-2-mis-viajes-design.md` (aprobado el 2026-12-20). Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md`. Lee los dos antes de empezar.

## Restricciones globales

Siguen vigentes todas las de las fases 0 y 1 (`docs/superpowers/plans/2026-12-19-fase-1-cuenta.md`, «Restricciones globales»): coste cero; solo la cuenta `Jerreramarcia`; autor `Jota <jerreramarcia@gmail.com>`; Claude no hace merge; identificadores en inglés y módulos y esquemas en español; TypeScript estricto; versiones exactas; nada nativo que no traiga Expo Go; `application` no importa `@app/contracts`; ni correos ni tokens en logs.

Además:
- **Sin pasos del usuario:** ningún proveedor que pida cuenta, clave o tarjeta.
- **Nadie fuera de `apps/api/src/modules/lugares/infrastructure/photon/` conoce Photon** (URL, formato de respuesta, parámetros). La app nunca habla con Photon.
- **La ubicación de la persona nunca se guarda ni va a logs, a Sentry ni a mensajes de error.** La ruta de traslado no registra sus parámetros.
- **«Ahora», «Hoy» y el estado del viaje usan la zona horaria del viaje, nunca la del teléfono ni la del Worker.**
- Prefijos de rutas: `/v1/viajes/*` y `/v1/lugares/*`, todas privadas (`Authorization: Bearer`, detrás de `requireProfile`).
- Viaje: `name` de 1 a 80 caracteres (con `trim`); `startDate ≤ endDate`; como mucho **90 días** (N = días entre fechas + 1). Fechas `YYYY-MM-DD`, horas `HH:mm` (24 h).
- Parada: `placeName` de 1 a 120; `placeAddress` hasta 200 o null; `durationMinutes` de 1 a 1440 o null; `notes` hasta 1000 o null; coste aproximado `{ amountMinor: entero ≥ 0 y ≤ 100000000, currency }` o null, con `currency` en `CurrencySchema` (`EUR`, `USD`, `GBP`, `JPY`).
- `Money` en unidades menores según la divisa: `EUR`, `USD` y `GBP` con 2 decimales, `JPY` con 0.
- Estimador de línea recta: Haversine × **1,3** a **4,8 km/h**, a pie, minutos redondeados hacia arriba y como mínimo **1**. La app muestra solo la distancia por encima de **3 km** en el Timeline; Hoy usa siempre los minutos.
- Photon: `lang=default`; `User-Agent` genérico `TravelTrovel/<versión de la API>`; timeout **4 s**; URL base en la variable `PHOTON_URL` (`https://photon.komoot.io`).
- Enlaces que se siguen: solo `maps.app.goo.gl`, `goo.gl` (ruta `/maps…`), `www.google.com`/`google.com` y `maps.google.com` (rutas `/maps…`), y `maps.apple.com`; como mucho **3** redirecciones, y cada salto tiene que seguir en esa lista.
- Búsquedas: la app espera **300 ms** tras la última tecla y **3** caracteres; la API limita `buscar`, `inverso` y `enlace` a **30 por 60 s por perfil** (binding nuevo `RATE_LIMIT_30`, namespaces `1003`, `2003` y `3003`).
- Atribución visible donde haya resultados de búsqueda: «© OpenStreetMap» y «Búsqueda: Photon».
- Códigos de error nuevos, que se añaden a `ERROR_CODES`:
  - `TRIP_DAYS_HAVE_STOPS` (409), con `details.days: number[]`;
  - `ID_CONFLICT` (409);
  - `PLACES_UNAVAILABLE` (503);
  - `PLACE_LINK_UNRECOGNIZED` (400).
- `ErrorResponseSchema` gana `error.details` opcional (`Record<string, unknown>`): cambio compatible.
- Etiqueta de la fase: `v0.3.0`.

## Foco de revisión

1. **El teléfono está en otra zona horaria, o el destino cambia de horario de verano o de día.**
   - Un viaje a Tokio (`Asia/Tokyo`) del 14 al 17 de octubre, con el reloj en `2026-10-13T16:30:00Z` (en Madrid, 13 oct; en Tokio, 14 oct 01:30) está **En curso, día 1**.
   - El estado y «Ahora» se calculan con la zona del viaje en el cambio de hora (`Europe/Lisbon`, 25 oct 2026).
   - Tareas 1, 5 y 10.
2. **Se arrastra una parada con hora adonde su hora no encaja**, o a otro día, o junto a otra con la misma hora.
   - Si no encaja, pierde la hora y se queda donde cayó; si encaja (incluida la misma hora que la vecina), la conserva.
   - Tarea 7.
3. **Se acortan las fechas de un viaje con paradas en los días que sobran.**
   - 409 `TRIP_DAYS_HAVE_STOPS` con `details.days` y nada cambia; mover el viaje sin perder días no toca las paradas.
   - Tarea 6.
4. **Photon no responde, tarda, devuelve 429 o algo raro; un enlace corto redirige fuera de la lista o en bucle.**
   - 503 `PLACES_UNAVAILABLE` en el primer caso, nunca 500; `PLACE_LINK_UNRECOGNIZED` en el segundo, sin pedir la URL de fuera.
   - Tarea 4.
5. **Un viaje ajeno, o una parada que pertenece a otro viaje.**
   - 404 `NOT_FOUND`, igual que si no existiera, en todas las rutas de `viajes`.
   - Tareas 6 y 7.

---

## Estructura de archivos

```
packages/shared/src/
  money.ts                    # Money, MINOR_UNITS, sumByCurrency
  zoned-time.ts               # nowInZone, addDays, daysBetween, tripStatus, dayNumberOn, nowAndNext
packages/contracts/src/
  viajes.ts  lugares.ts       # esquemas y rutas OpenAPI
  errors.ts                   # + códigos y details opcional
apps/api/src/modules/lugares/
  domain/place.ts             # Place, Coordinates, TravelEstimate
  application/ports.ts        # Geocoding, TravelTimeEstimator, MapLinkResolver, TimeZoneLookup
  application/*.contract.ts   # baterías de contrato de Geocoding y TravelTimeEstimator
  infrastructure/straight-line-estimator.ts
  infrastructure/tz-lookup.ts
  infrastructure/in-memory-geocoding.ts
  infrastructure/photon/      # PhotonGeocoding + fixtures/*.json
  infrastructure/map-links.ts # LinkMapResolver
  http/routes.ts              # /v1/lugares/*
  index.ts
apps/api/src/modules/viajes/
  domain/trip.ts  domain/stop-order.ts
  application/trip-repository.ts  trip-repository.contract.ts  trip-use-cases.ts  stop-use-cases.ts
  infrastructure/schema.ts  drizzle-trip-repository.ts  in-memory-trip-repository.ts
  http/routes.ts
  index.ts
apps/mobile/src/features/viajes/   # api, hooks, pantallas y componentes
apps/mobile/src/features/sistema/  # + estados genéricos (Error, Éxito, Cargando, Sin conexión)
apps/mobile/app/(tabs)/mis-viajes.tsx
apps/mobile/app/viajes/…           # ver tarea 8
```

---

### Task 1: Núcleo compartido: `Money` y horas con zona

**Files:**
- Create: `packages/shared/src/money.ts`, `packages/shared/src/zoned-time.ts` y sus tests
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Produces:
  - `type Money = { amountMinor: number; currency: "EUR" | "USD" | "GBP" | "JPY" }`; `MINOR_UNITS: Record<Money["currency"], number>`; `sumByCurrency(items: (Money | null)[]): Money[]` (una entrada por divisa, en orden de primera aparición, sin nulls).
  - `nowInZone(timeZone: string, now: Date): { date: string; time: string }` (`YYYY-MM-DD`, `HH:mm`), con `Intl.DateTimeFormat` (funciona en Workers y en Hermes).
  - `addDays(date: string, days: number): string`; `daysBetween(from: string, to: string): number`.
  - `tripStatus(trip: { startDate: string; endDate: string }, today: string): "upcoming" | "ongoing" | "past"`.
  - `dayNumberOn(trip: { startDate: string; endDate: string }, today: string): number | null` (1..N si está dentro).
  - `nowAndNext(stops: { id: string; startTime: string | null; durationMinutes: number | null }[], time: string): { nowId: string | null; nextId: string | null }`: las paradas vienen en su orden; «Ahora» según la regla del spec §7.5 (de su hora a hora + duración; sin duración, hasta la siguiente parada con hora o fin del día; las sin hora nunca); «Después» = la primera parada con hora cuya hora es > `time`.
  - `minutesUntil(from: string, to: string): number` entre dos `HH:mm` del mismo día.

- [ ] **Step 1: tests que fallan.**
  - `nowInZone("Asia/Tokyo", new Date("2026-10-13T16:30:00Z"))` → `{ date: "2026-10-14", time: "01:30" }`; `nowInZone("Europe/Madrid", …mismo)` → `{ date: "2026-10-13", time: "18:30" }`.
  - `nowInZone("Europe/Lisbon", new Date("2026-10-25T00:30:00Z"))` → `"01:30"` y `new Date("2026-10-25T01:30:00Z")` → `"01:30"` (cambio de hora).
  - `tripStatus({startDate:"2026-10-14",endDate:"2026-10-17"}, "2026-10-13")` → `"upcoming"`; `"2026-10-14"` y `"2026-10-17"` → `"ongoing"`; `"2026-10-18"` → `"past"`.
  - `dayNumberOn(…, "2026-10-16")` → `3`; fuera → `null`. `daysBetween("2026-02-27","2026-03-01")` → `2`.
  - `nowAndNext` con `[A 09:00 60 min, B sin hora, C 11:00 sin duración, D 14:00]`: a las `09:30` → `{nowId:A, nextId:C}`; a las `10:15` → `{nowId:null, nextId:C}`; a las `12:00` → `{nowId:C, nextId:D}`; a las `08:00` → `{nowId:null, nextId:A}`; a las `15:00` → `{nowId:D, nextId:null}`.
  - `sumByCurrency([{amountMinor:600,currency:"EUR"}, null, {amountMinor:3000,currency:"JPY"}, {amountMinor:1800,currency:"EUR"}])` → `[{2400,EUR},{3000,JPY}]`.
- [ ] **Step 2:** comprueba que fallan: `pnpm --filter @app/shared test`.
- [ ] **Step 3:** implementa. Las fechas `YYYY-MM-DD` se operan en UTC a mediodía para no depender de la zona del proceso.
- [ ] **Step 4:** en verde, más `pnpm typecheck` en todo el monorepo.
- [ ] **Step 5: commit:** `feat(shared): Money y horas con zona horaria`.

### Task 2: Contratos de `viajes` y `lugares`

**Files:**
- Create: `packages/contracts/src/viajes.ts`, `packages/contracts/src/lugares.ts` y sus tests
- Modify: `packages/contracts/src/errors.ts`, `packages/contracts/src/index.ts`, `packages/contracts/src/schemas.ts` (si hace falta `MoneySchema`)

**Interfaces:**
- Consumes: `CurrencySchema`, `ErrorResponseSchema`, el patrón `createRoute` de `perfil.ts`.
- Produces (esquemas OpenAPI con nombre):
  - `PlaceSchema`: `{ name, address: string|null, lat, lng, source: "search"|"map"|"link", ref: string|null }`; lat en [-90, 90], lng en [-180, 180].
  - `TravelSchema`: `{ distanceMeters: int ≥ 0, minutes: int ≥ 1, mode: "walk", estimator: string }`.
  - `StopSchema`: `{ id, dayNumber, position, place: PlaceSchema, startTime: string|null, durationMinutes, estimatedCost: MoneySchema|null, notes, travelFromPrevious: TravelSchema|null }`.
  - `TripSummarySchema`: `{ id, name, destination: PlaceSchema, timeZone, startDate, endDate, status: "upcoming"|"ongoing"|"past", archived: boolean, dayCount, stopCount }`.
  - `TripSchema`: `TripSummarySchema` + `days: { dayNumber, date, stops: StopSchema[] }[]`.
  - `TripCreateSchema`: `{ id?: uuid, name, destination: PlaceSchema, startDate, endDate }`; `TripPatchSchema`: parcial de `name`, `destination`, `startDate`, `endDate`.
  - `StopCreateSchema`: `{ id?: uuid, dayNumber, place, startTime?, durationMinutes?, estimatedCost?, notes? }`; `StopPatchSchema`: parcial de los mismos sin `id` ni `dayNumber`; `StopMoveSchema`: `{ dayNumber, index: int ≥ 0 }`.
  - Rutas `viajes`: `GET /v1/viajes` → `{ trips: TripSummary[] }`; `POST /v1/viajes` → 201 `Trip` (200 si ya existía, mismo dueño); `GET|PATCH|DELETE /v1/viajes/{tripId}` (→ `Trip`, `Trip`, 204); `POST /v1/viajes/{tripId}/archivar` y `/reabrir` → `Trip`; `POST /v1/viajes/{tripId}/paradas` → 201 `Trip`; `PATCH|DELETE /v1/viajes/{tripId}/paradas/{stopId}` → `Trip`; `POST /v1/viajes/{tripId}/paradas/{stopId}/mover` → `Trip`. Las operaciones de paradas devuelven el `Trip` entero para que la app no tenga que recalcular nada.
  - Rutas `lugares`: `GET /v1/lugares/buscar?q&lat?&lng?&limit?` (q de 3 a 200, limit 1..10, por defecto 8) → `{ places: Place[] }`; `GET /v1/lugares/inverso?lat&lng` → `{ place: Place }`; `POST /v1/lugares/enlace` `{ text: 1..2000 }` → `{ place: Place }`; `GET /v1/lugares/traslado?fromLat&fromLng&toLat&toLng` → `TravelSchema`.
  - Los 4 códigos de error de las Restricciones globales y `details` opcional.

- [ ] **Step 1: tests que fallan.** `TripCreateSchema` rechaza `name: "   "`, `startDate: "2026-02-30"` y `endDate` anterior a `startDate` (refine); `StopCreateSchema` rechaza `startTime: "24:00"`, `durationMinutes: 0` y `estimatedCost: { amountMinor: 1.5, … }`; `PlaceSchema` rechaza `lat: 91`. La regla de 90 días va en el dominio (tarea 5), no aquí.
- [ ] **Step 2:** fallan. **Step 3:** implementa y regenera el OpenAPI con `pnpm --filter @app/api contracts:generate`. **Step 4:** en verde, sin deriva de OpenAPI.
- [ ] **Step 5: commit:** `feat(contracts): viajes y lugares`.

### Task 3: `lugares`: puertos, estimador de línea recta y zona horaria

**Files:**
- Create: `apps/api/src/modules/lugares/domain/place.ts`, `application/ports.ts`, `application/geocoding.contract.ts`, `application/travel-time-estimator.contract.ts`, `infrastructure/straight-line-estimator.ts`, `infrastructure/tz-lookup.ts`, `infrastructure/in-memory-geocoding.ts`, `index.ts` y tests
- Modify: `apps/api/package.json` (dependencia de zona horaria)

**Interfaces:**
- Produces (tipos propios, sin `@app/contracts`):
  - `type Coordinates = { lat: number; lng: number }`; `type Place = Coordinates & { name: string; address: string | null; source: "search" | "map" | "link"; ref: string | null }`; `type TravelEstimate = { distanceMeters: number; minutes: number; mode: "walk"; estimator: string }`.
  - `interface Geocoding { search(query: string, opts: { near?: Coordinates; limit: number }): Promise<Place[]>; reverse(at: Coordinates): Promise<Place | null> }`; los fallos del proveedor lanzan `PlacesUnavailableError`.
  - `interface TravelTimeEstimator { estimate(from: Coordinates, to: Coordinates): Promise<TravelEstimate> }`.
  - `interface MapLinkResolver { resolve(text: string): Promise<Place | null> }`.
  - `interface TimeZoneLookup { zoneAt(at: Coordinates): string }`.
  - `StraightLineEstimator` (nombre `"straight-line"`), `LocalTimeZoneLookup`, `InMemoryGeocoding` (sitios precargados; búsqueda por subcadena sin tildes).
  - `describeGeocodingContract(make)` y `describeTravelTimeEstimatorContract(make)`.
  - `index.ts` exporta tipos, puertos y adaptadores, que es lo único que `viajes` y `main.ts` pueden importar.

- [ ] **Step 1: tests que fallan.**
  - Estimador: de Puerta del Sol (40.41690, -3.70345) a Plaza Mayor (40.41553, -3.70742) → distancia ≈ 1,3 × Haversine (±1 m) y `minutes` = `ceil(distancia / (4800/60))`; mismo punto → `{ distanceMeters: 0, minutes: 1 }`.
  - Contrato del estimador: minutos ≥ 1, distancia ≥ 0, simétrico.
  - Zona: Kioto (35.0116, 135.7681) → `Asia/Tokyo`; Lisboa (38.7223, -9.1393) → `Europe/Lisbon`; mitad del Atlántico (30, -40) → una zona `Etc/…` válida para `Intl`.
  - Contrato de `Geocoding` con `InMemoryGeocoding`: `search` respeta `limit`, devuelve `source: "search"`, y una consulta sin resultados → `[]`.
- [ ] **Step 2:** fallan. **Step 3:** implementa.
- [ ] **Step 4:** en verde; además `pnpm --filter @app/api exec wrangler deploy --dry-run --outdir dist-check` y comprueba que el bundle comprimido sigue muy por debajo de 3 MB (anota el tamaño en el informe).
- [ ] **Step 5: commit:** `feat(lugares): puertos, traslados en línea recta y zona horaria`.

### Task 4: `lugares`: Photon, enlaces de mapas y rutas

**Files:**
- Create: `apps/api/src/modules/lugares/infrastructure/photon/photon-geocoding.ts`, `photon/fixtures/*.json`, `infrastructure/map-links.ts`, `http/routes.ts` y tests; `apps/api/src/scripts/smoke-photon.ts`
- Modify: `apps/api/src/platform/config.ts` (`PHOTON_URL`), `apps/api/wrangler.jsonc` (`PHOTON_URL` y `RATE_LIMIT_30` en los tres entornos), `apps/api/src/main.ts` (`RATE_LIMIT_BINDINGS` + composición), `apps/api/src/app.ts`, `apps/api/src/rate-limit-policies.test.ts`, `apps/api/package.json` (`smoke:photon`), `.dev.vars.example` o equivalente

**Interfaces:**
- Consumes: puertos de la tarea 3; `requireAuth`, `requireProfile`, `RateLimiter`; contrato de la tarea 2.
- Produces:
  - `new PhotonGeocoding({ baseUrl, fetch, userAgent, timeoutMs })`: `GET {baseUrl}/api?q&limit&lang=default[&lat&lon]` y `GET {baseUrl}/reverse?lat&lon&lang=default`. De cada feature GeoJSON: `name` (o calle + número si no hay), `address` = calle y número, ciudad y país unidos por «, » (null si nada), coordenadas de `geometry.coordinates` `[lon, lat]`, `ref` = `"osm:<osm_type>:<osm_id>"`. Respuesta no 2xx, timeout, JSON inválido → `PlacesUnavailableError`.
  - `new LinkMapResolver({ fetch, geocoding })`: reglas del spec §7.3 y de las Restricciones globales; redirecciones con `redirect: "manual"`; texto que no es URL → `geocoding.search(text, { limit: 1 })[0] ?? null` con `source: "link"`.
  - `LUGARES_RATE_POLICIES = { placesPerProfile: { limit: 30, windowSeconds: 60 } }`, clave `lugares:<profileId>`.
  - `registerLugaresRoutes(app, { geocoding, links, estimator, rateLimiter })`; `buscar` pasa `near` si llegan `lat` y `lng`; `traslado` no tiene límite ni log de parámetros.
  - `PlacesUnavailableError` → 503 `PLACES_UNAVAILABLE`; `resolve` → null → 400 `PLACE_LINK_UNRECOGNIZED`.

- [ ] **Step 1: graba los fixtures.** Con `curl` contra `https://photon.komoot.io`: `api?q=fushimi%20inari&limit=3&lang=default`, `api?q=zzzzqqqq&limit=3&lang=default` y `reverse?lat=34.9671&lon=135.7727&lang=default`. Guarda las respuestas tal cual en `photon/fixtures/`. Para los enlaces, escribe a mano los ejemplos de la lista del Step 2.
- [ ] **Step 2: tests que fallan.**
  - Contrato de `Geocoding` también con `PhotonGeocoding` sobre un `fetch` falso que sirve los fixtures.
  - Fixture de Fushimi → el primer sitio se llama `Fushimi Inari Taisha` (o el nombre que traiga el fixture), con lat ≈ 34.967 y `ref` que empieza por `osm:`.
  - `fetch` que no responde en 4 s, 429 y `"<html>"` → `PlacesUnavailableError`.
  - Enlaces → sitio con coordenadas: `https://www.google.com/maps/place/Fushimi+Inari+Taisha/@34.9671,135.7727,17z` → (34.9671, 135.7727) y nombre `Fushimi Inari Taisha`; `https://www.google.com/maps/search/?api=1&query=34.9671,135.7727`; `https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari`; un enlace con `!3d34.9671!4d135.7727`.
  - Enlace corto `https://maps.app.goo.gl/abc` que redirige (302) a una URL de Google con `@lat,lng` → resuelto; que redirige a `https://evil.example/` → `null` **sin** que el `fetch` falso reciba la petición a `evil.example`; 4 redirecciones seguidas → `null`.
  - `https://maps.apple.com/?address=Rua%20Augusta%2C%20Lisboa` sin coordenadas → busca con `geocoding`.
  - Rutas: sin token → 401; la búsqueda 31 de un perfil en 60 s → 429 y la de otro perfil → 200; Photon caído → 503 `PLACES_UNAVAILABLE`; texto no reconocido → 400 `PLACE_LINK_UNRECOGNIZED`.
  - El test de políticas comprueba también `LUGARES_RATE_POLICIES` contra `RATE_LIMIT_BINDINGS`.
- [ ] **Step 3:** fallan. **Step 4:** implementa. `smoke:photon` hace una búsqueda real e imprime cuántos resultados hay; no corre en el CI.
- [ ] **Step 5:** en verde (`test`, `typecheck`, `lint`, `boundaries`). **Step 6: commit:** `feat(lugares): Photon, enlaces de mapas y rutas`.

### Task 5: `viajes`: dominio, datos y repositorio

**Files:**
- Create: `apps/api/src/modules/viajes/domain/trip.ts`, `application/trip-repository.ts`, `application/trip-repository.contract.ts`, `infrastructure/schema.ts`, `infrastructure/drizzle-trip-repository.ts`, `infrastructure/in-memory-trip-repository.ts`, tests y la migración de Drizzle
- Modify: `apps/api/drizzle.config.ts` (`schemaFilter` + `viajes`)

**Interfaces:**
- Consumes: `Place`, `TravelEstimate` (tarea 3); `Money`, `daysBetween` (tarea 1); `uuidv7`.
- Produces:
  - Tablas del esquema `viajes`, como en el spec §7.2: `trips` (`id uuid pk`, `owner_profile_id uuid not null` con índice, `name`, `destination_name`, `destination_address`, `destination_lat double precision`, `destination_lng double precision`, `destination_source`, `destination_ref`, `time_zone`, `start_date date`, `end_date date`, `archived_at timestamptz`, `created_at`, `updated_at`) y `stops` (`id uuid pk`, `trip_id uuid not null references trips on delete cascade`, `day_number int`, `position int`, `place_name`, `place_address`, `lat`, `lng`, `place_source`, `place_ref`, `start_time time`, `duration_minutes int`, `estimated_cost_minor bigint`, `estimated_cost_currency text`, `notes`, `travel_distance_m int`, `travel_minutes int`, `travel_mode text`, `travel_estimator text`, `created_at`, `updated_at`), con `check` de coste (los dos o ninguno) e índice único (`trip_id`, `day_number`, `position`) diferible.
  - Dominio: `type Trip`, `type Stop` (como el contrato, con `estimatedCost: Money | null`, `travelFromPrevious: TravelEstimate | null`); `validateTripDates(start, end): void` (lanza `DomainError` 400 `INVALID_REQUEST` si `end < start` o más de 90 días); `MAX_TRIP_DAYS = 90`.
  - `interface TripRepository`: `findById(id)`, `listByOwner(ownerProfileId)`, `insert(trip)`, `update(trip)`, `delete(id)`, `deleteByOwner(ownerProfileId): Promise<number>`, `getStops(tripId)`, `replaceDayStops(tripId, dayNumbers: number[], stops: Stop[])` (sustituye de forma atómica las paradas de esos días), `withTransaction(fn)`.
  - `describeTripRepositoryContract(make)`, que pasan los dos adaptadores.

- [ ] **Step 1: tests que fallan.** Contrato del repositorio: insertar y leer un viaje con destino y zona; `listByOwner` no devuelve viajes de otro dueño; `replaceDayStops` de los días 1 y 2 deja el día 3 intacto y conserva `position` 0..n-1; borrar un viaje borra sus paradas; `deleteByOwner` devuelve cuántos borró; coste con `JPY` se guarda y se lee igual. Dominio: 1 al 90 de días válido, 91 → error.
- [ ] **Step 2:** fallan (`test` y `test:int`). **Step 3:** implementa y genera la migración (`pnpm --filter @app/api db:generate`).
- [ ] **Step 4:** en verde, sin deriva de migraciones. **Step 5: commit:** `feat(viajes): datos y repositorio de viajes y paradas`.

### Task 6: `viajes`: casos de uso de viajes, rutas y RGPD

**Files:**
- Create: `apps/api/src/modules/viajes/application/trip-use-cases.ts`, `application/access.ts`, `http/routes.ts`, `index.ts` y tests
- Modify: `apps/api/src/app.ts`, `apps/api/src/main.ts` (composición con `DrizzleTripRepository`)

**Interfaces:**
- Consumes: tarea 5; `TimeZoneLookup` (tarea 3, vía `modules/lugares/index.ts`); `nowInZone`, `tripStatus` (tarea 1); `requireProfile`, `currentProfile`; `EventBus`; `DataExportRegistry`.
- Produces:
  - `canAccessTrip(trip: Trip, profileId: string): boolean` en `access.ts` (en esta fase, `trip.ownerProfileId === profileId`); todos los casos de uso la usan y responden `DomainError` 404 `NOT_FOUND` si es `false`.
  - Casos de uso: `createTrip`, `listTrips`, `getTrip`, `updateTrip`, `archiveTrip`, `reopenTrip`, `deleteTrip`, cada uno con `(deps: { repo, timeZones, now }, profileId, …)`.
    - `createTrip` con `id` existente: mismo dueño → devuelve el existente (la ruta responde 200); otro dueño → 409 `ID_CONFLICT`.
    - `updateTrip` que acorta: si algún día > N nuevo tiene paradas → 409 `TRIP_DAYS_HAVE_STOPS` con `details.days` ordenados; si cambia el destino → recalcula `timeZone`.
    - Estado con `tripStatus(trip, nowInZone(trip.timeZone, now()).date)`.
  - `registerViajesRoutes(app, deps)`; `TripSchema.days[].date` = `addDays(startDate, dayNumber - 1)`.
  - Sección de exportación `"viajes"`: `{ trips: Trip[] }` con sus paradas; suscripción a `identidad.AccountDeleted` → `repo.deleteByOwner(profileId)`.

- [ ] **Step 1: tests que fallan** (rutas con repositorio en memoria y reloj fijo, más integración con Postgres):
  - Crear a Kioto (35.0116, 135.7681) → `timeZone: "Asia/Tokyo"`, `dayCount: 4` del 14 al 17 de octubre.
  - Reloj `2026-10-13T16:30:00Z` → `status: "ongoing"` (Foco 1).
  - Repetir el `POST` con el mismo `id` → 200 y un único viaje; el mismo `id` desde otro perfil → 409 `ID_CONFLICT`.
  - Acortar del 14–17 al 14–15 con una parada el día 4 → 409, `details.days: [4]`, y el viaje no cambia; mover a 20–23 (mismos 4 días) → 200 y la parada sigue en el día 4 (Foco 3).
  - `GET`, `PATCH`, `archivar` y `DELETE` de un viaje de otro perfil → 404 (Foco 5).
  - Archivar → `archived: true`; reabrir → `false`; `DELETE` → 204 y luego 404.
  - La exportación de datos incluye `viajes.trips` con sus paradas; publicar `AccountDeleted` borra los viajes de ese perfil y no los de otro.
- [ ] **Step 2:** fallan. **Step 3:** implementa. **Step 4:** en verde (`test`, `test:int`, `boundaries`).
- [ ] **Step 5: commit:** `feat(viajes): crear, editar, archivar y eliminar viajes`.

### Task 7: `viajes`: paradas, orden y traslados

**Files:**
- Create: `apps/api/src/modules/viajes/domain/stop-order.ts`, `application/stop-use-cases.ts` y tests
- Modify: `apps/api/src/modules/viajes/http/routes.ts`, `apps/api/src/modules/viajes/index.ts`, `apps/api/src/app.ts` y `main.ts` (inyectar el estimador)

**Interfaces:**
- Consumes: tareas 5 y 6; `TravelTimeEstimator` vía `modules/lugares/index.ts`.
- Produces:
  - `stop-order.ts`, puro:
    - `insertByTime(day: Stop[], stop: Stop): Stop[]`: sin hora → al final; con hora → justo antes de la primera parada con hora mayor que la suya, o al final si no hay.
    - `moveStop(day: Stop[], stop: Stop, index: number): Stop[]`: lo coloca en `index`; si tiene hora y la parada con hora anterior tiene hora mayor, o la siguiente con hora tiene hora menor, le pone `startTime: null`. Las horas iguales encajan.
    - `renumber(day: Stop[]): Stop[]` (`position` 0..n-1).
  - `withTravel(day: Stop[], estimator): Promise<Stop[]>`: primera parada sin traslado; cada siguiente con `estimate(anterior, actual)`.
  - Casos de uso: `addStop`, `updateStop` (cambiar `startTime` recoloca con `insertByTime`; cambiar `place` recalcula traslados), `deleteStop`, `moveStopTo(tripId, stopId, { dayNumber, index })` (mismo día u otro; recalcula los dos días). Todos en una transacción y con `replaceDayStops`.
  - `dayNumber` fuera de 1..N → 400 `INVALID_REQUEST`; `stopId` de otro viaje → 404.

- [ ] **Step 1: tests que fallan.**
  - Día `[A 09:00, B 11:00, C sin hora, D 17:00]`: mover D al índice 0 → D pierde la hora y queda primera (Foco 2); mover B al índice 2 (detrás de C) → conserva `11:00`; mover A detrás de D → A pierde la hora.
  - Mover una parada de `11:00` entre dos de `11:00` y `12:00` → la conserva.
  - Mover D al día 2 `[E 08:00]` en el índice 0 → D pierde la hora en el día 2; el día 1 queda `[A, B, C]` renumerado y con los traslados recalculados.
  - Poner `startTime: "10:00"` a C → se coloca entre A y B.
  - Añadir sin hora → al final; con `13:00` → entre B y D.
  - Traslados: la primera parada de cada día tiene `travelFromPrevious: null`; el resto, `estimator: "straight-line"`.
  - Parada de otro viaje en la ruta de este viaje → 404; `dayNumber: 5` en un viaje de 4 días → 400.
- [ ] **Step 2:** fallan. **Step 3:** implementa. **Step 4:** en verde (`test`, `test:int`).
- [ ] **Step 5: commit:** `feat(viajes): paradas, orden por hora y traslados`.

### Task 8: App: Mis viajes, crear, ficha, archivar y eliminar

**Files:**
- Create: `apps/mobile/src/features/viajes/api.ts`, `useTrips.ts`, `TripsListScreen.tsx`, `TripsEmptyState.tsx`, `NewTripScreen.tsx`, `TripFormScreen.tsx`, `TripDetailsScreen.tsx`, `ArchiveTripScreen.tsx`, `DeleteTripScreen.tsx`, `TripArchivedScreen.tsx`, `TripDeletedScreen.tsx`, `DestinationPicker.tsx` y sus tests; `apps/mobile/src/features/sistema/StateScreen.tsx` (error, éxito, cargando, sin conexión)
- Create (rutas): `apps/mobile/app/viajes/_layout.tsx`, `nuevo.tsx`, `crear.tsx`, `eliminado.tsx`, `[tripId]/ficha.tsx`, `[tripId]/editar.tsx`, `[tripId]/archivar.tsx`, `[tripId]/archivado.tsx`, `[tripId]/eliminar.tsx`
- Modify: `apps/mobile/app/(tabs)/mis-viajes.tsx`, `apps/mobile/src/locales/es.json` y `en.json`, `apps/mobile/package.json`

**Interfaces:**
- Consumes: rutas de las tareas 2, 4 y 6 vía el cliente tipado autenticado (`src/lib/api.ts`); `nowInZone`, `tripStatus`, `dayNumberOn`, `daysBetween` (tarea 1).
- Produces: hooks `useTrips()`, `useTrip(tripId)`, `useCreateTrip()`, `useUpdateTrip(tripId)`, `useArchiveTrip`, `useReopenTrip`, `useDeleteTrip`, con claves de React Query `["viajes"]` y `["viajes", tripId]`; las mutaciones guardan el `Trip` devuelto en la caché. `useSearchPlaces(query, near?)` con la espera de 300 ms y 3 caracteres. `DestinationPicker` lo reutiliza la tarea 9.

- [ ] **Step 1:** instala las dependencias de la app de una vez con `npx expo install react-native-maps expo-location react-native-gesture-handler react-native-reanimated react-native-draggable-flatlist`, fija las versiones exactas y aplica la configuración que pida Expo SDK 58 (plugin de Babel de Reanimated o Worklets). Comprueba que `pnpm --filter @app/mobile start` arranca sin errores de módulos.
- [ ] **Step 2: tests que fallan.**
  - Sin viajes → pantalla de primera vez con «Añadir un viaje» (y sin «Planificar un viaje»).
  - Con un viaje en curso, uno próximo y uno pasado → En curso primero, luego el próximo con «Faltan N días» y el pasado en la pestaña Pasados; los archivados solo en Archivados.
  - Nuevo viaje solo enseña «Añadir mi propio viaje».
  - Formulario: nombre vacío y fin antes de inicio → errores en los campos; destino obligatorio, elegido con `DestinationPicker`, que muestra «© OpenStreetMap · Búsqueda: Photon».
  - Editar y acortar con 409 `TRIP_DAYS_HAVE_STOPS` → mensaje que nombra los días de `details.days`.
  - Ficha: Editar, Archivar y Eliminar, sin viajeros. Eliminar exige marcar «Entiendo que no se puede recuperar». Archivado → «Deshacer» reabre.
  - 503 o sin red → `StateScreen` con «Reintentar».
- [ ] **Step 3:** fallan. **Step 4:** implementa con los textos de los bocetos 16, 17, 40, 44, 69, 71, 76 y 78 (sin las partes de otras fases, spec §2).
- [ ] **Step 5:** en verde (`test`, `typecheck`, `lint`). **Step 6: commit:** `feat(mobile): Mis viajes, crear, ficha, archivar y eliminar`.

### Task 9: App: itinerario, añadir sitio y tarjeta de parada

**Files:**
- Create: `apps/mobile/src/features/viajes/ItineraryScreen.tsx` (lectura, boceto 96), `ItineraryEditScreen.tsx` (52), `AddPlaceScreen.tsx` (20), `MapPickScreen.tsx` (106), `PasteLinkScreen.tsx` (107), `StopCardScreen.tsx` (1), `StopForm.tsx`, `openInMaps.ts` y tests
- Create (rutas): `apps/mobile/app/viajes/[tripId]/index.tsx`, `itinerario.tsx`, `sitio.tsx`, `sitio-mapa.tsx`, `sitio-enlace.tsx`, `parada/[stopId].tsx`
- Modify: `apps/mobile/src/features/viajes/api.ts` y `useTrips.ts`, locales

**Interfaces:**
- Consumes: tarea 8; rutas de paradas (tarea 7) y de lugares (tarea 4).
- Produces: hooks `useAddStop(tripId)`, `useUpdateStop`, `useDeleteStop`, `useMoveStop`; `openInMaps(place: { name; lat; lng }): Promise<void>` (iOS `maps.apple.com/?ll=lat,lng&q=nombre`, Android `geo:lat,lng?q=lat,lng(nombre)`); `formatTravel(t: { distanceMeters; minutes }): string` («≈ 1,2 km · 15 min a pie», solo «≈ 5,4 km» por encima de 3 km); , `£`, `¥`).

- [ ] **Step 1: tests que fallan.**
  - El itinerario muestra una pestaña por día (`dayCount`) y las paradas en su orden con hora, duración y coste.
  - Al soltar una parada arrastrada se llama a `mover` con `{ dayNumber, index }` y se pinta el `Trip` devuelto (si la API le quitó la hora, la parada sale sin hora).
  - Añadir sitio: buscar → elegir → día y hora → `POST paradas`; pegar `https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari` → «Hemos encontrado» con el sitio y «Usar este sitio»; 400 `PLACE_LINK_UNRECOGNIZED` → mensaje y «Ajustar en el mapa».
  - Mapa: confirmar el pin llama a `inverso` y usa el resultado con `source: "map"`; sin permiso de ubicación se centra en el destino del viaje.
  - Tarjeta de parada: «Abrir en Mapas» llama a `openInMaps` con las coordenadas de la parada.
  - `formatTravel({ distanceMeters: 1200, minutes: 15 })` → `"≈ 1,2 km · 15 min a pie"`; `{ 5400, 68 }` → `"≈ 5,4 km"`. `formatMoney({ amountMinor: 1250, currency: "EUR" })` → `"12,50 €"`; `{ 600, "EUR" }` → `"6 €"`; `{ 3000, "JPY" }` → `"3000 ¥"`; `{ 999, "USD" }` → `"9,99 US$"`.
- [ ] **Step 2:** fallan. **Step 3:** implementa (`react-native-maps` y `react-native-draggable-flatlist` con mocks en Jest).
- [ ] **Step 4:** en verde. **Step 5: commit:** `feat(mobile): itinerario, añadir sitio y tarjeta de parada`.

### Task 10: App: Timeline del día y Hoy

**Files:**
- Create: `apps/mobile/src/features/viajes/TimelineScreen.tsx` (2, 142, 143), `TodayScreen.tsx` (3), `LocationPermissionScreen.tsx` (64, 90), `useDeviceLocation.ts` y tests
- Create (rutas): `apps/mobile/app/viajes/[tripId]/hoy.tsx`, `apps/mobile/app/viajes/[tripId]/dia/[dayNumber].tsx`
- Modify: `apps/mobile/app/viajes/[tripId]/index.tsx` (pestañas Plan y Hoy; Hoy solo si `status === "ongoing"`), `api.ts` (`useTravel(from, to)`), locales

**Interfaces:**
- Consumes: `nowInZone`, `nowAndNext`, `minutesUntil`, `sumByCurrency` (tarea 1); `GET /v1/lugares/traslado` (tarea 4); `formatTravel`, `formatMoney`, `openInMaps` (tarea 9).
- Produces: `useDeviceLocation(): { status: "unknown" | "granted" | "denied"; coords: Coordinates | null; request(): Promise<void> }`, que pide el permiso solo al llamar a `request`; `leaveInMinutes(nowTime: string, nextStartTime: string, travelMinutes: number): number` (puede ser negativo: «Ya deberías haber salido»).

- [ ] **Step 1: tests que fallan** (reloj falso de Jest):
  - Timeline del día 1 de Kioto: traslados entre paradas con `formatTravel` y coste del día con paradas de 11 €, 35 € y 3000 ¥ → «≈ 46 € + ≈ 3000 ¥» con `sumByCurrency`.
  - Hoy con el reloj en `2026-10-14T04:22:00Z` (13:22 en Tokio) y el teléfono en `Europe/Madrid` y el día `[10:30 · 120 min, 13:30 · 60 min, 15:30]` → «Ahora · 13:22», sin parada en «Ahora» (la de las 10:30 acabó a las 12:30) y «Después» la de las 13:30 (Foco 1); a las 13:45 (`04:45Z`), «Ahora» es la de las 13:30 y «Después» la de las 15:30.
  - Con permiso concedido → `traslado` desde las coordenadas del teléfono; denegado → desde la parada anterior, y se ve la tarjeta de permiso denegado con «Abrir Ajustes» (`Linking.openSettings`).
  - `leaveInMinutes("13:22", "13:30", 12)` → `-4`; `("13:00", "13:30", 12)` → `18`.
  - «Saltar» quita la parada de «Ahora» solo en el estado local.
  - La ubicación nunca se pasa al logger ni a Sentry (mock del logger sin llamadas con coordenadas).
- [ ] **Step 2:** fallan. **Step 3:** implementa. **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(mobile): Timeline del día y Hoy con la hora del destino`.

### Task 11: Despliegue, prueba en el iPhone y cierre de la fase (con el usuario)

**Files:**
- Create: `docs/fases/fase-2-checklist.md`, `apps/mobile/e2e/viajes.yaml` (Maestro, ejecución aplazada)
- Modify: `README.md` (variables nuevas, `smoke:photon`), `docs/adr/0004-lugares-photon-y-traslados.md` (nuevo: Photon, línea recta, puertos y cómo cambiarlos)

- [ ] **Step 1:** `smoke:photon` contra Photon real → hay resultados.
- [ ] **Step 2:** push de la rama y PR a `main`; CI verde (`ci`; `auth-contract` saltada si no toca `identidad`). El usuario mergea; staging se despliega solo.
- [ ] **Step 3:** el usuario prueba en el iPhone con Expo Go contra staging los flujos del spec §2, incluido un viaje en otra zona horaria y Hoy (con un viaje de prueba con fechas de hoy).
- [ ] **Step 4:** SQL en staging: tras borrar una cuenta de prueba con viajes, no quedan filas en `viajes.trips` ni `viajes.stops` de ese perfil.
- [ ] **Step 5:** con el sí del usuario, etiqueta `v0.3.0` sobre `main` y despliegue a producción; smoke de `/v1/sistema/estado`.
- [ ] **Step 6:** checklist con las evidencias y PR de cierre; el usuario la mergea = fase aprobada.

## Autorrevisión

- **Cobertura del spec:** §2 Mis viajes, Nuevo viaje, crear y editar → tareas 6 y 8; ficha, archivar y eliminar → 6 y 8; itinerario y orden → 7 y 9; añadir sitio (buscar, mapa, enlace) → 4 y 9; tarjeta de parada → 9; Timeline y Hoy → 1 y 10; permiso de ubicación → 9 y 10; estados genéricos → 8; RGPD → 6. §7.3 puertos y adaptadores → 3 y 4; uso justo y atribución → 4 y 8. §7.5 decisiones menores → 1, 6, 7 y 10. §8 criterios → 1, 4, 5, 6, 7 y 11.
- **Tipos:** `Place`, `TravelEstimate`, `Money` y los nombres de rutas se definen una vez (tareas 1–3) y se usan igual después.
- **Foco de revisión:** cada punto tiene su test en la tarea indicada.
