# Fase 6a · Marketplace de planes gratis, con fotos y vídeos: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que cualquiera, también sin cuenta, descubra, busque y lea planes gratis con fotos y vídeos; que con cuenta los guarde, los ordene en listas y los meta en sus viajes; que quien hizo un viaje lo publique como plan eligiendo qué fotos y vídeos salen (y difuminando lo que quiera), con una revisión antes de salir; que el viaje tenga su itinerario con fotos y su diario de recuerdos; y que la app salga con los seis planes de partida.

**Arquitectura:**
1. Una tarea de deuda de la fase 5.
2. La API:
   - contratos nuevos (`planes`, `guardados`) y ampliados (`medios`, `viajes`);
   - `medios` gana vídeos (con la ubicación quitada y servidos por rangos), recuerdos con nota y visibilidad, y los medios propios de los planes;
   - módulo nuevo `planes`: versiones inmutables, lectura pública, búsqueda en Postgres detrás de `SearchIndex`, asistente de borrador, revisión, usar un plan en un viaje;
   - módulo nuevo `guardados`: planes, lugares y listas privadas o de grupo;
   - carga de los planes de partida y de las cuentas revisoras desde GitHub Actions.
3. La app:
   - explorar sin cuenta, Descubrir, Buscar, la ficha con su galería, visor y vídeo;
   - guardar y Guardados (con los planes guardados sin red);
   - añadir un plan a un viaje y «Añadir a mi día»;
   - publicar en cuatro pasos con el álbum de cada parada, elegir qué se publica, personas y herramienta de difuminar;
   - Mis planes publicados y Revisar planes;
   - itinerario con fotos, diario del viaje y añadir recuerdo.

**Tecnología:**
- API: Hono y `@hono/zod-openapi` en Cloudflare Workers, Drizzle y Neon Postgres (extensiones `unaccent` y `pg_trgm`), R2 con binding.
- App: Expo SDK 58, Expo Router, TanStack Query con persistencia, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-video`, `expo-video-thumbnails`, `@shopify/react-native-skia`.

**Spec:** `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md`. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 6, §10) y de `docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md`.

## Restricciones globales

**Alcance** (spec §3)
- Fuera de esta fase: reseñas, valoraciones y «Mejor valorados»; perfil público; denunciar un plan o una foto; avisos de visitantes; listas públicas; «Plan probado»; precios, comprar, comisiones, datos fiscales, enlaces de afiliado, «Reservar», ajuste a fechas; «¿A dónde vas? Planifica por presupuesto», calendario y «Encaja con mis fechas»; detectar personas o caras; editar o recortar vídeos y difuminar vídeos; `GaleriaPrevia` y `PlanVistaPrevia`; cambios en Hoy.
- Lo que en un boceto es de otra fase no se pinta (precios de pago, «Comprar», «Plan probado», reseñas, «Denunciar», «Reservar», aviso de afiliación, ficha de datos fiscales, «Gratis o de pago»).

**Planes** (spec §2.4–§2.11, §6.2)
- Estados: `draft`, `in_review`, `published`, `rejected`, `hidden`. Autoría: `profile` (con `authorProfileId`) o `app`.
- Una versión aprobada no cambia nunca. Editar un plan publicado crea la versión siguiente como borrador; la publicada sigue a la vista hasta aprobar la nueva.
- Un viaje da como mucho un plan (único por `sourceTripId` entre los planes de `profile`).
- Solo se publica desde un viaje que organizo y con al menos una parada.
- Categorías: `escapadas`, `gastronomia`, `naturaleza`, `cultura`, `a-pie`, `familia` (las de `contenido/planes/plan.schema.json`). Ritmo: `tranquilo`, `equilibrado`, `intenso`. Nivel de precio de una parada: `gratis`, `€`, `€€`, `€€€`. Los valores exactos salen de `plan.schema.json`: si difieren de esta línea, manda el esquema.
- Campos de parada: los de `plan.schema.json` (`hora`, `duracionMin`, `nombre`, `tipo`, `barrio`, `lat`, `lng`, `precio`, `rincon`, `queHacer`, `consejo?`, `trasladoSiguiente?{modo, minutos}`, `fuentes[]`). Día: `dia`, `titulo`, `excursion?{destino, modo, minutosIda, porQue}`. En el contrato van en inglés y camelCase (`time`, `durationMinutes`, `name`, `kind`, `neighborhood`, `lat`, `lng`, `priceLevel`, `isHiddenGem`, `whatToDo`, `tip`, `travelToNext`, `sources`); `sources` no sale en las respuestas públicas.
- Topes de texto (texto plano, recortado): título 4..90, resumen 20..600, para quién ≤300, mejor época ≤300, consejo general ≤300 (3..8 consejos al enviar; 0..8 en borrador), «qué hacer» ≤800, consejo de parada ≤400, nombre de parada 1..120, barrio ≤80, tipo ≤40, nota de rechazo ≤500, nota de recuerdo ≤500, nombre de lista 1..60.
- Al enviar a revisión se exige: título, resumen, al menos una categoría, cada parada con nombre, hora y coordenadas, la casilla marcada. **Fotos y vídeo opcionales.** Las reglas de enviar viven en el caso de uso, no en el modelo.
- Casilla del paso 4: «Confirmo que he estado en estos lugares y que las fotos son mías o de mi grupo de viaje, con su permiso.»
- Usar un plan: solo viajes donde mi rol es `organizer` o `traveler`; los días del plan se copian seguidos desde el día de empezar; solo se ofrecen los días donde cabe entero; un uso por viaje suma 1 a `uses`.
- Motivos de rechazo: `missing_prices`, `photos_not_own`, `personal_data`, `copied_content`, `offensive`, `other`, cada uno con paradas o medios afectados opcionales.

**Acceso**
- Lectura pública sin sesión: lista, búsqueda, ficha y medios de planes `published` (y de `hidden` solo para quien lo guardó o lo hizo, con `hiddenByAuthor: true`). Límite por IP con `RATE_LIMIT_30`.
- Borradores, versiones sin aprobar y sus medios: solo el autor y las cuentas revisoras. A cualquier otra persona, **404 `NOT_FOUND`**.
- Revisión: solo perfiles en `planes.reviewers`; a los demás, 404 (no se revela que existe). Un revisor puede revisar sus propios planes.
- Lista de grupo: la leen y editan los miembros activos del viaje; quien no lo es, 404.
- Recuerdo `private`: solo su autor; para el resto, 404, y sus medios no salen en ninguna lista del viaje.
- Toda decisión de acceso se toma en un caso de uso de la API. La app solo oculta.

**Medios** (spec §2.12, §2.14, §6.4)
- Fotos: los topes y la comprobación sin metadatos de la fase 5 (`PHOTO_MAX_BYTES`, `THUMB_MAX_BYTES`, `PHOTO_HAS_METADATA`) valen también para las fotos nuevas de un plan (las difuminadas).
- Vídeo: MP4 o MOV (cabecera `ftyp` con marca `isom`, `iso2`, `mp41`, `mp42`, `avc1`, `M4V ` o `qt  `), **≤ 30,5 s** según `mvhd`, **≤ 50 MB** (`VIDEO_MAX_BYTES = 52_428_800`); portada JPEG ≤ `THUMB_MAX_BYTES` con la misma comprobación sin metadatos. Errores: `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `422 VIDEO_TOO_LONG`.
- **Ubicación de los vídeos:** el servidor recorre las cajas de `moov` (a cualquier profundidad) y la `meta` de primer nivel, y **cambia el tipo de toda caja `udta` y `meta` a `free`**, sin cambiar tamaños (los desplazamientos de `stco`/`co64` siguen valiendo). Así no queda ninguna ubicación (`©xyz`, `com.apple.quicktime.location.ISO6709`) ni otro metadato de usuario.
- Un vídeo por parada en un plan; en el diario, un recuerdo lleva una o varias fotos o un vídeo. 12 fotos como mucho por parada de un plan.
- Los vídeos se sirven con `Range` (respuesta 206 con `Content-Range`, `Accept-Ranges: bytes`), `nosniff`, y el `Cache-Control` de la fase 5 (privado) o `public, max-age=31536000, immutable` para medios de planes publicados.
- Claves R2: `trips/<tripId>/videos/<videoId>/<intento>` y `-poster`; `plans/<planId>/<version>/<mediaId>` y `-thumb` / `-poster`.
- R2 nunca dentro de una transacción (como en la fase 5). Las fotos y vídeos del viaje que se eligen para un plan se **copian** a claves del plan al enviar a revisión.
- Límite de subidas por perfil de la fase 5 (30/min) cuenta también vídeos y medios de planes.
- Espacio: un aviso en los registros (y a Sentry) cuando el total guardado en `medios` pase de 8 GB (`STORAGE_WARN_BYTES = 8_589_934_592`), calculado con las sumas de tamaños de las tablas, no listando R2.

**Datos y pruebas** (como en las fases 4 y 5)
- Migraciones solo hacia delante, con `pnpm --filter @app/api db:generate`; los esquemas `planes` y `guardados` se añaden a `schemaFilter` de `apps/api/drizzle.config.ts`. Las extensiones y la configuración de búsqueda van en una migración SQL a mano (`CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS pg_trgm;` y `CREATE TEXT SEARCH CONFIGURATION es_unaccent ...`).
- Contrato `/v1` con cambios solo compatibles. Después de registrar rutas: `pnpm contracts:generate`.
- `createDb` con `max: 1`: se autoriza y se piden datos de otros módulos antes de `withTransaction`; dentro, solo el repo de la transacción.
- Fronteras: `planes` y `guardados` hablan con `viajes`, `grupo`, `gastos` y `medios` por puertos implementados en `app.ts` con la API pública de cada módulo; nunca leen sus tablas.
- Cada flujo nuevo de la API tiene un caso en `apps/api/src/app.int.test.ts` (`createApp` con todos los repos Drizzle, `max: 1`, `FileStorage` en memoria).
- TDD. Al terminar cada tarea, en verde: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, `pnpm format:check`.
- Tests de integración solo contra un Postgres desechable de Docker:
  1. `docker run -d --rm --name tt-pg-<tarea> -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app -p 554<nn>:5432 postgres:18`
  2. `db:migrate` con `DATABASE_URL=postgres://app:app@localhost:554<nn>/app` y luego `test:int`.
  3. Parar el contenedor al acabar.

  Nunca contra el `.env.local` de la raíz (Neon staging). No se leen ni se imprimen `.env*` ni `.dev.vars`.
- Rate limits solo con `RATE_LIMIT_1/5/30`.

**App**
- Cada pantalla nueva, fiel a su boceto con piezas de `@app/ui`; se añade a `apps/mobile/comparar.json` y se comprueba con `pnpm --filter @app/mobile comparar`. La maqueta gana planes, guardados, vídeos y recuerdos; `check:maqueta` en verde.
- Bocetos (en `disenos/`): `Descubrir`, `PlanGratis`, `PlanGratisInvitado`, `GratisAnadido`, `NecesitasCuentaGratis`, `AdaptarPlanGratis`, `Buscar`, `Filtros`, `SinResultados`, `Guardados`, `GuardadosLugares`, `GuardadosListas`, `NuevaLista`, `Publicar`, `Publicar2Gratis` (con el aviso de `Publicar2`), `Publicar3`, `EditarMedia`, `EditarMediaParada`, `ElegirFotosPublicar`, `FotoConPersonas`, `Publicar4`, `ExitoRevision`, `PlanesPublicados`, `PlanRechazado`, `CorregirPlan`, `EditarPlan`, `Normas`, `GaleriaPlan`, `GaleriaGratis`, `GaleriaLugar`, `VisorFoto`, `Main`, `TimelineFotos`, `Timeline`, `Plan`, `FichaViaje`, `DiarioViaje`, `AnadirRecuerdo`.
- Textos en `apps/mobile/src/locales/es.json` (y `en.json` solo si el espacio de nombres ya existe allí). Los que dan los bocetos, literales.
- Zonas táctiles de al menos 44 px; `typography` y `fonts`; `minHeight`, nunca altura fija con texto.
- Para volver, `useGoBack(fallback)` o `router.dismissTo`; nunca `router.back()` a secas.
- Fronteras: una feature solo importa de otra su `index.ts`. `viajes` no importa `planes`, `medios` ni `guardados`: lo que el plan del viaje necesite le llega como prop desde la ruta.
- Subidas con `localFilePart` (`apps/mobile/src/lib/localFilePart.ts`) por el cliente de subidas (`getUploadClient`).
- Paquetes nuevos con `pnpm --filter @app/mobile exec expo install <paquete>` (versión de SDK 58); solo los que funcionan en Expo Go.
- Vídeo elegido con `expo-image-picker`: `mediaTypes: ["videos"]`, `videoMaxDuration: 30`, `videoExportPreset: VideoExportPreset.H264_1280x720` (iOS); en Android se comprueba el tamaño antes de subir (`VIDEO_MAX_BYTES`).

**Git**
- Rama `fase-6a` desde `main`, con el diseño (`fase-6a-diseno`) mergeado en ella.
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`. Identidad de la config local. Trailers de la sesión al final de cada mensaje.
- Ejecutar un workflow que escribe en producción (`revisores.yml` contra producción) y etiquetar `v*`: solo con el sí del usuario.

**Dos líneas en paralelo** (opcional): tras la tarea 2 (contratos), la línea API (3–9) y la línea app (10–17) solo comparten los contratos; la app usa la maqueta hasta que la API esté. La tarea 18 (itinerario y diario) necesita la 3.

## Foco de revisión

1. **Borrador ajeno o versión sin aprobar:** sin sesión, con otra cuenta no revisora o con un id adivinado, la ficha y los medios de un plan `draft`, `in_review` o `rejected`, o la versión 2 en curso de un plan publicado, dan 404; la versión 1 publicada se sigue viendo. Lo prueba la tarea 5.
2. **Vídeo con ubicación:** un MP4 con `moov/udta/©xyz` y un MOV con `moov/meta` (clave `com.apple.quicktime.location.ISO6709`) se guardan en R2 sin esas cajas (tipo `free`), con el mismo tamaño, y siguen siendo un MP4 válido (el `mdat` en el mismo sitio). Lo prueba la tarea 3; en el móvil, la tarea 19.
3. **Usar un plan que no cabe:** un plan de 4 días en un viaje de 3 da `422 PLAN_DOES_NOT_FIT` y no crea nada; desde el día 3 de un viaje de 5, también; desde el día 2, crea las paradas en los días 2–5 detrás de las que había, en una sola transacción de `viajes`. Lo prueba la tarea 7.
4. **Foto del viaje borrada antes de enviar:** si una foto o vídeo elegido para el borrador ya no está al enviar, `409 PLAN_MEDIA_MISSING` con los ids, no se cambia el estado y no queda nada copiado a medias en R2. Lo prueba la tarea 6.
5. **Recuerdo privado:** un recuerdo `private` y sus fotos no salen en el diario, en el álbum ni en «Con fotos» para otra persona del viaje, ni se pueden elegir para un plan ajeno; su URL de imagen da 404. Lo prueba la tarea 4.

---

## Estructura de archivos

```
contenido/planes/                     # de la rama contenido-planes: 6 JSON, plan.schema.json, validar.mjs, LEEME.md
packages/contracts/src/planes.ts  guardados.ts  (+ medios.ts, viajes.ts, errors.ts, index.ts)
apps/api/src/platform/video.ts        # recorrer cajas MP4/MOV: marca, duración, quitar udta/meta
apps/api/src/platform/file-storage.ts # gana get con rango y copy
apps/api/src/modules/medios/          # + videos, recuerdos, medios de planes
apps/api/src/modules/planes/
  domain/plan.ts  review.ts  fit.ts
  application/plan-repository.ts (+ contract)  search-index.ts  public-use-cases.ts  draft-use-cases.ts
              review-use-cases.ts  use-plan.ts  ports.ts  cleanup.ts
  infrastructure/schema.ts  drizzle-plan-repository.ts  in-memory-plan-repository.ts  postgres-search-index.ts  in-memory-search-index.ts
  http/routes.ts  public-routes.ts  review-routes.ts   index.ts
  scripts/seed-plans.ts  set-reviewer.ts
apps/api/src/modules/guardados/       # domain, application, infrastructure, http (mismo patrón)
.github/workflows/revisores.yml       # workflow_dispatch: entorno + correo
apps/mobile/src/features/planes/      # descubrir, buscar, ficha, galería, usar, publicar, mis planes, revisión
apps/mobile/src/features/guardados/
apps/mobile/src/features/medios/      # + vídeo, recuerdos, diario, difuminar, elegir para publicar
apps/mobile/app/planes/[planId]/index.tsx  galeria.tsx  parada/[stopId].tsx  con-fotos.tsx  usar.tsx  guardado.tsx
apps/mobile/app/buscar.tsx  filtros.tsx  necesitas-cuenta.tsx  explorar.tsx
apps/mobile/app/guardados/listas/nueva.tsx  listas/[listId].tsx
apps/mobile/app/publicar/index.tsx  [planId]/detalles.tsx  paradas.tsx  parada/[stopId].tsx  elegir/[stopId].tsx  personas/[mediaId].tsx  difuminar/[mediaId].tsx  revisar.tsx  enviado.tsx
apps/mobile/app/mis-planes/index.tsx  [planId].tsx  [planId]/corregir.tsx  normas.tsx
apps/mobile/app/revision/index.tsx  [planId].tsx
apps/mobile/app/viajes/[tripId]/diario/index.tsx  nuevo.tsx
```

---

### Task 1: Deuda de la fase 5

**Files:**
- Modify (según cada punto): `apps/mobile/src/features/{cartera,medios,viajes,sinconexion,gastos}/**`, `apps/api/src/modules/{cartera,medios,grupo}/**`, `apps/api/src/platform/file-storage.ts`; `BookingFormScreen.tsx` se parte en piezas en `features/cartera/form/`.

**Interfaces:**
- Produces: `useOnlineAction()` o el patrón que ya use la fase 5 para desactivar con motivo (reutilízalo; no crees otro); `FileStorage.delete` con reintento.

- [ ] **Step 1: tests que fallan**, uno por punto del spec §2.1:
  - sin red, Editar reserva, Colocar y Borrar fotos, editar parada, Archivar, Eliminar viaje y el mapa salen desactivados con el motivo de la fase 5;
  - un `POST` de reserva, fichero o foto que recibe 409 `ID_CONFLICT` y cuyo contenido coincide con lo que hay en el servidor (se pide con `GET`) se da por hecho; si no coincide, error como hoy;
  - un 429 en una sincronización lanzada desde `useChange` programa la reanudación (el mismo temporizador que `ExpensesOutboxSync`); un 5xx con red encolado como `attempted` lanza `syncOutbox`;
  - cerrar sesión llama a `Image.clearDiskCache()` y `Image.clearMemoryCache()` (o lo equivalente del componente de imagen que use la app);
  - un `FileStorage.delete` que falla se reintenta 3 veces con espera corta y, si sigue fallando, deja la clave en una tabla `medios.pending_deletions` que barre el siguiente borrado o un cron diario (`scheduled` del Worker; si no hay cron configurado, el barrido va al principio de cada borrado);
  - al arrancar, la carpeta y las claves de una cuenta que no es la actual y lleva más de 30 días sin entrar se borran;
  - `undoGuestClaim` emite `MemberLeft` (o el evento que use `cartera` para borrar las privadas) y las reservas privadas de esa cuenta se borran.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. Parte `BookingFormScreen` en piezas de menos de 250 líneas sin cambiar su comportamiento (los tests actuales siguen igual); números sueltos a tokens de `@app/ui`; tests nuevos del borrado en dos pasos, abrir un PDF y el brillo en Android.
- [ ] **Step 4:** lo que no quepa se apunta en `docs/fases/fase-6a-checklist.md` (sección «Pendiente»).
- [ ] **Step 5:** en verde (incluido `test:int` en Docker).
- [ ] **Step 6: commit:** `chore(fase-6a): deuda de la fase 5`.

### Task 2: Contratos de planes, guardados y medios

**Files:**
- Create: `packages/contracts/src/planes.ts`, `guardados.ts` (+ tests).
- Modify: `packages/contracts/src/medios.ts`, `viajes.ts`, `errors.ts`, `index.ts` (+ tests).

**Interfaces:**
- Produces:
  - **Errores nuevos:** `VIDEO_TOO_LONG` (422), `PLAN_DOES_NOT_FIT` (422), `PLAN_MEDIA_MISSING` (409, `details: { mediaIds: uuid[] }`), `PLAN_ALREADY_EXISTS` (409, `details: { planId }`), `PLAN_NOT_SUBMITTABLE` (422, `details: { missing: string[] }`).
  - **Planes:**
    - `PLAN_CATEGORIES`, `PLAN_PACES`, `PRICE_LEVELS`, `PLAN_STATUSES`, `REJECTION_REASONS` (valores de las Restricciones globales);
    - `PlanStopSchema`, `PlanDaySchema` (con `excursion`), `PlanMediaSchema = { id, kind: "photo"|"video", stopId: uuid | null, width, height, durationSeconds: number | null, position }`;
    - `PlanSummarySchema = { id, title, city, country, days, stops, categories, author: { kind: "app"|"profile", name }, uses, cover: PlanMedia | null, featured }`;
    - `PlanSchema = PlanSummary + { version, summary, forWhom, pace, bestTime, budgetPerDayEur: int | null, tips: string[], checkedOn: date | null, timeZone, itinerary: PlanDay[], media: PlanMedia[], hiddenByAuthor: boolean, saved: boolean }`;
    - públicas: `GET /v1/planes` (query `q?`, `categoria?`, `duracion?: "1"|"2"|"3"|"4+"`, `destacados?: boolean`, `cursor?`, `limit` 1..50 por defecto 20 → `{ plans: PlanSummary[], nextCursor }`), `GET /v1/planes/{planId}` (→ `Plan`), `GET /v1/planes/{planId}/medios/{mediaId}/{imagen|miniatura|video|portada}`;
    - con sesión: `POST /v1/planes/{planId}/usar` (`{ trip: { tripId } | { arrivalDate: date }, startDay: int ≥ 1 }` → 201 `{ tripId }`), `GET /v1/planes/{planId}/usar/opciones` (→ `{ trips: { tripId, name, days, startDays: int[], destinationMismatch: boolean }[] }`), `POST /v1/planes/{planId}/paradas/{stopId}/a-mi-dia` (`{ tripId, dayNumber }` → 201);
    - creador: `GET /v1/mis-planes` (→ `{ plans: MyPlan[] }`, `MyPlan = PlanSummary + { status, draftStep: 1..4 | null, rejection: Rejection | null, publishedVersion: int | null, hasDraftVersion: boolean }`), `POST /v1/mis-planes` (`{ tripId }` → 201 `Draft`, o 409 `PLAN_ALREADY_EXISTS`), `GET|PUT /v1/mis-planes/{planId}/borrador` (`Draft = { planId, version, step, details, itinerary, selection: DraftSelection[], peopleConfirmed: boolean }`; `DraftSelection = { stopId, source: { kind: "trip", mediaId } | { kind: "plan", mediaId }, position, people: "none"|"blurred"|"permission" }`), `POST /v1/mis-planes/{planId}/borrador/recargar`, `POST /v1/mis-planes/{planId}/borrador/fotos` (multipart como la foto de la fase 5 → 201 `{ mediaId }`, para las difuminadas), `POST /v1/mis-planes/{planId}/enviar` (`{ confirmed: true }` → 200 `MyPlan`), `POST /v1/mis-planes/{planId}/nueva-version`, `POST /v1/mis-planes/{planId}/ocultar`, `POST /v1/mis-planes/{planId}/mostrar`, `DELETE /v1/mis-planes/{planId}` (solo si nunca se publicó);
    - revisión: `GET /v1/revision/planes` (cola `in_review`, el más antiguo primero), `GET /v1/revision/planes/{planId}` (→ `Plan` de la versión enviada + `selection` con `people`), `POST .../aprobar`, `POST .../rechazar` (`{ reasons: { reason, stopIds?: uuid[], mediaIds?: uuid[] }[] (≥1), note: ≤500 | null }`), `POST .../destacar` (`{ featured: boolean }`).
  - **Guardados:** `GET /v1/guardados/planes`, `PUT|DELETE /v1/guardados/planes/{planId}`; `GET /v1/guardados/lugares`, `POST /v1/guardados/lugares` (`{ planId, stopId }` → 201 `SavedPlace = { id, name, kind, neighborhood, lat, lng, planId, planTitle }`), `DELETE /v1/guardados/lugares/{placeId}`; `GET|POST /v1/guardados/listas` (`ListInput = { name, visibility: "private"|"trip", tripId: uuid | null }`), `GET|PUT|DELETE /v1/guardados/listas/{listId}`, `POST /v1/guardados/listas/{listId}/elementos` (`{ planId } | { placeId }`), `DELETE /v1/guardados/listas/{listId}/elementos/{itemId}`.
  - **Medios:**
    - `VIDEO_MAX_BYTES`, `VIDEO_MAX_SECONDS = 30`, `PLAN_STOP_MAX_PHOTOS = 12`;
    - `POST /v1/viajes/{tripId}/videos` (multipart: `id`, `memoryId?`, `dayNumber?`, `stopId?`, `takenAt?`, `durationSeconds`, `width`, `height`, `video`, `poster` → 201 `Video`), `GET /v1/viajes/{tripId}/videos/{videoId}/{video|portada}`, `DELETE`;
    - `POST /v1/viajes/{tripId}/recuerdos` (`{ id, note: ≤500 | null, dayNumber, stopId, visibility: "group"|"private" }` → 201 `Memory`), `PATCH|DELETE /v1/viajes/{tripId}/recuerdos/{memoryId}`; la foto de la fase 5 gana `memoryId?` al subir;
    - `GET /v1/viajes/{tripId}/diario` (query `dayNumber?`, `cursor?` → `{ entries: DiaryEntry[], nextCursor }`, `DiaryEntry = { memory: Memory | null, author: { name } | null, media: ({ kind: "photo", photo: Photo } | { kind: "video", video: Video })[], dayNumber, stopId, at }`); las fotos de la fase 5 sin recuerdo salen como entradas sin nota;
    - `GET /v1/viajes/{tripId}/medios-por-parada` (→ `{ stops: { stopId, photos: Photo[], videos: Video[] }[] }`, para «Con fotos»).
  - **Viajes:** `StopSchema` gana `sourcePlan: { planId, version, stopId } | null` (solo lectura); `TripSchema` gana `plan: { planId, title, authorName } | null`.

- [ ] **Step 1: tests de esquema que fallan:** `PlanStop` con `priceLevel: "€€€€"` se rechaza; `UsePlanInput` sin `trip` se rechaza; `RejectInput` con `reasons: []` se rechaza; `ListInput` con `visibility: "trip"` y `tripId: null` se rechaza; `DraftSelection.people` fuera de los tres valores se rechaza; las respuestas públicas no tienen `sources`; las rutas documentan 404, 409, 413, 415 y 422 donde toca.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3: commit:** `feat(contracts): planes, guardados, vídeos y recuerdos`.

### Task 3: `medios`: vídeos con la ubicación quitada, servidos por rangos

**Files:**
- Create: `apps/api/src/platform/video.ts` (+ test con MP4 y MOV construidos en el test).
- Modify: `apps/api/src/platform/file-storage.ts`, `r2-file-storage.ts`, `in-memory-file-storage.ts`, `upload.ts`; `apps/api/src/modules/medios/**` (tabla `videos`, rutas, casos de uso); migración; `app.int.test.ts`.

**Interfaces:**
- Produces:
  - `inspectVideo(bytes: Uint8Array): { contentType: "video/mp4" | "video/quicktime"; durationSeconds: number } | null` (null si no es MP4/MOV legible);
  - `stripVideoMetadata(bytes: Uint8Array): Uint8Array` (misma longitud; `udta` y `meta` → `free`);
  - `FileStorage.get(key, range?: { offset: number; length?: number }): Promise<{ body: ReadableStream; size: number; range?: { offset; length } } | null>` y `FileStorage.copy(fromKey, toKey): Promise<void>` (en R2, `get` + `put` en streaming);
  - tabla `medios.videos` (id, trip_id, uploaded_by, memory_id, day_number, stop_id, taken_at, duration_seconds, width, height, size, storage_key, poster_key, created_at);
  - `TripDeleted` borra vídeos y su prefijo; `AccountDeleted` deja `uploaded_by = null` como las fotos.

- [ ] **Step 1: tests que fallan:**
  - el caso 2 del Foco de revisión;
  - `inspectVideo` da la duración de `mvhd` (versión 0 y 1); un MP4 de 31 s da `422 VIDEO_TOO_LONG`; un fichero sin `ftyp` o con un PNG, `415`; 50 MB + 1 byte, `413` (con `bodyLimit` antes de leer);
  - portada con APP1 `Exif`, `422 PHOTO_HAS_METADATA`;
  - `GET .../video` con `Range: bytes=0-1023` da 206, `Content-Range: bytes 0-1023/<total>` y 1024 bytes; sin `Range`, 200 entero; un rango fuera del fichero, 416;
  - `viewer` no sube (403); quien no es miembro, 404;
  - el aviso de espacio: con la suma de tamaños por encima de `STORAGE_WARN_BYTES` se llama al `errorReporter` una vez por subida.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. Recorrer cajas: tamaño de 32 bits, `1` = tamaño de 64 bits a continuación, `0` = hasta el final; contenedores a recorrer dentro de `moov`: `moov`, `trak`, `mdia`, `minf`, `edts`, `udta`, `meta` (la `meta` de MP4 tiene 4 bytes de versión y flags antes de sus hijas; la de QuickTime, no: distínguelas mirando si los 4 bytes siguientes forman un tipo de caja conocido como `hdlr`). Lo que no se puede recorrer, `415`.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(medios): vídeos sin ubicación, servidos por rangos`.

### Task 4: `medios`: recuerdos, diario y medios por parada

**Files:**
- Modify: `apps/api/src/modules/medios/**` (tabla `memories`, `photos.memory_id`, casos de uso de recuerdos y diario, rutas); migración; `app.int.test.ts`.

**Interfaces:**
- Consumes: tarea 3.
- Produces:
  - tabla `medios.memories` (id, trip_id, author_profile_id, note, day_number, stop_id, visibility, created_at, updated_at); `photos.memory_id` y `videos.memory_id` nulos;
  - `listDiary(deps, profileId, tripId, { dayNumber?, cursor? })`, `mediaByStop(deps, profileId, tripId)`; ambas filtran los medios de recuerdos `private` ajenos;
  - puerto exportado para `planes`: `TripMediaSource.getForPlan(profileId, tripId, mediaIds): Promise<{ id, kind, stopId, width, height, durationSeconds, size, storageKey, thumbOrPosterKey, visibleToProfile: boolean }[]>` y `PlanMediaStore` (`copyFromTrip`, `putBlurredPhoto`, `listForPlan`, `deleteVersion`, `deletePlan`, `serve`), con tabla `medios.plan_media` (id, plan_id, version, stop_id, kind, storage_key, thumb_or_poster_key, width, height, duration_seconds, size, position, source_media_id, people).
- [ ] **Step 1: tests que fallan:**
  - el caso 5 del Foco de revisión;
  - crear un recuerdo y subir dos fotos con su `memoryId`: el diario da una entrada con la nota y las dos fotos; una foto de la fase 5 sin recuerdo sale como entrada sin nota del grupo;
  - el autor cambia la visibilidad a `private` y deja de salir para el resto; borrar un recuerdo borra sus medios (filas y R2);
  - `mediaByStop` agrupa por parada y deja fuera lo privado ajeno;
  - `copyFromTrip` copia en R2 a `plans/<planId>/<version>/...` y crea filas `plan_media`; si falta un medio, no copia nada y devuelve los que faltan.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(medios): recuerdos, diario y medios de los planes`.

### Task 5: `planes`: modelo, lectura pública y búsqueda

**Files:**
- Create: `apps/api/src/modules/planes/{domain,application,infrastructure,http}/**`, migraciones (Drizzle y la SQL de extensiones y búsqueda), tests.
- Modify: `apps/api/drizzle.config.ts`, `apps/api/src/app.ts`, `app.int.test.ts`.

**Interfaces:**
- Consumes: tareas 2 y 4 (`PlanMediaStore.listForPlan`, `serve`).
- Produces:
  - tablas `planes.plans`, `plan_versions`, `plan_days`, `plan_stops`, `plan_reviews`, `reviewers`, `plan_uses`, `plan_search` (spec §6.2); `plan_search` tiene `document tsvector` (configuración `es_unaccent`, pesos A título y ciudad, B resumen, C nombres de paradas) y `city_norm text` con índice de trigramas; se rellena al aprobar;
  - `SearchIndex` (puerto): `upsert(planId, doc)`, `remove(planId)`, `search({ q?, categories?, duration?, featured?, cursor?, limit }): { ids: string[], nextCursor }`; adaptadores Postgres y en memoria con el mismo test de contrato;
  - `getPublicPlan(deps, viewer: profileId | null, planId)`, `listPublicPlans(deps, query)`;
  - orden: con `q`, por `ts_rank` y luego trigramas de la ciudad; sin `q`, por `uses` y luego el más reciente.
- [ ] **Step 1: tests que fallan:**
  - el caso 1 del Foco de revisión;
  - buscar «lisboa», «LISBOA» y «Lisbóa» encuentra el plan de Lisboa; «miradouro» lo encuentra por una parada; «kyoto» encuentra Kioto por trigramas de la ciudad si su `city` o un alias lo permite (si no, apúntalo como límite en el checklist);
  - `duracion=4+` deja fuera los de 3 días; `categoria=gastronomia` filtra;
  - un plan `hidden` no sale en la lista; su ficha da 404 a un desconocido y se ve con `hiddenByAuthor: true` para su autor y para quien lo guardó (el puerto `SavedPlans.isSaved` lo da `guardados`, tarea 8; hasta entonces, un fake);
  - sin sesión se lee; 31 peticiones en 60 s desde la misma IP dan 429;
  - la respuesta pública no lleva `sources`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera las migraciones.
- [ ] **Step 4:** en verde, `test:int` (con las extensiones en el Postgres de Docker), `contracts:generate`.
- [ ] **Step 5: commit:** `feat(planes): planes publicados, ficha pública y búsqueda`.

### Task 6: `planes`: borrador desde un viaje y enviar a revisión

**Files:**
- Create: `apps/api/src/modules/planes/application/draft-use-cases.ts`, `ports.ts` (+ tests).
- Modify: `apps/api/src/modules/planes/http/routes.ts`, `apps/api/src/app.ts` (puertos), `app.int.test.ts`.

**Interfaces:**
- Consumes: tareas 4 y 5.
- Produces:
  - puertos: `TripSource.readForPlan(profileId, tripId): { trip: { name, destinationName, timeZone, startDate, days }, stops: { id, dayNumber, position, name, lat, lng, startTime, durationMinutes, travelToNext, estimatedCost } [], role }` (404 si no soy miembro; 403 si no organizo); `TripBudget.perPersonPerDay(tripId): number | null` (`gastos`, en EUR redondeado);
  - `createDraft`, `getDraft`, `saveDraft`, `reloadDraft`, `uploadDraftPhoto`, `submitDraft`, `startNewVersion`, `hidePlan`, `showPlan`, `deleteNeverPublished`;
  - el borrador inicial: título = nombre del viaje, ciudad = destino, días y paradas del viaje (nivel de precio desde `estimatedCost`: 0 → `gratis`, < 15 € → `€`, < 40 € → `€€`, resto `€€€`; sin coste → `null` hasta que el autor lo ponga), `step = 1`.
- [ ] **Step 1: tests que fallan:**
  - el caso 4 del Foco de revisión;
  - un viaje que no organizo da 403; uno sin paradas, `422 PLAN_NOT_SUBMITTABLE` al crear; un viaje con plan, `409 PLAN_ALREADY_EXISTS` con su `planId`;
  - cambiar el viaje después de crear el borrador no lo cambia; `recargar` rehace el itinerario y conserva los textos de las paradas que siguen (por id de parada del viaje);
  - `enviar` sin la casilla o sin categoría da `422 PLAN_NOT_SUBMITTABLE` con `missing`; sin fotos se envía;
  - se puede elegir una foto que subió otra persona del grupo; una de un recuerdo `private` ajeno, no (`404`);
  - 13 fotos en una parada, 400; dos vídeos en una parada, 400;
  - la vista de un borrador nunca lleva localizadores, gastos sueltos ni nombres del grupo (comprueba el JSON entero contra los datos del viaje de prueba);
  - `nueva-version` sobre un publicado crea la versión 2 como borrador y la 1 sigue pública.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. Enviar: valida, copia medios (`PlanMediaStore.copyFromTrip`) fuera de la transacción, y en la transacción pasa a `in_review`; si la transacción falla, borra lo copiado.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(planes): borrador desde un viaje y envío a revisión`.

### Task 7: `planes`: revisión, avisos, usar un plan y borrar la cuenta

**Files:**
- Create: `apps/api/src/modules/planes/application/review-use-cases.ts`, `use-plan.ts`, `cleanup.ts`, `domain/fit.ts`, `http/review-routes.ts` (+ tests).
- Modify: `apps/api/src/modules/viajes/**` (columnas `source_plan_id`, `source_plan_version`, `source_plan_stop_id` en `stops`; caso de uso `addStopsFromPlan` en una transacción; `Trip.plan`), `apps/api/src/modules/notificaciones/**` (tipos `plan_approved`, `plan_rejected`), `apps/api/src/app.ts`, migraciones, `app.int.test.ts`.

**Interfaces:**
- Consumes: tareas 5 y 6.
- Produces:
  - `approve`, `reject`, `setFeatured`, `listReviewQueue`, `getForReview`; eventos `PlanApproved { planId, authorProfileId }` y `PlanRejected { planId, authorProfileId }` → avisos dentro de la app;
  - `startDaysThatFit(planDays: number, tripDays: number): number[]` en `domain/fit.ts`;
  - `usePlan(deps, profileId, planId, { trip, startDay })`, `addStopToMyDay(deps, profileId, planId, stopId, { tripId, dayNumber })`, `useOptions(deps, profileId, planId)`; `destinationMismatch` = el centro de las paradas del plan está a más de 150 km del centro de las paradas del viaje (si el viaje no tiene paradas, `false`) [Ruling del plan: aproximado, como dice el spec];
  - `viajes.addStopsFromPlan(profileId, tripId, startDay, days: { stops: NewStop[] }[])` y `viajes.createTripFromPlan(profileId, { name, destinationName, timeZone, startDate, days })`;
  - `AccountDeleted` borra los planes del perfil (filas, búsqueda, `PlanMediaStore.deletePlan`) y su fila de revisor; `dataExport` gana `planes` (mis planes con su última versión).
- [ ] **Step 1: tests que fallan:**
  - el caso 3 del Foco de revisión;
  - aprobar publica la versión y la mete en la búsqueda; con una versión publicada anterior, la sustituye y borra los medios de la vieja;
  - rechazar sin motivos, 400; el autor ve el rechazo en `MyPlan.rejection`; reenviar tras corregir vuelve a `in_review`;
  - un no revisor recibe 404 en todas las rutas de revisión; un revisor aprueba su propio plan;
  - aprobar y rechazar crean un aviso para el autor;
  - `startDaysThatFit(4, 5)` da `[1, 2]`; `(4, 3)` da `[]`;
  - «Nuevo viaje» con `arrivalDate` crea el viaje con los días del plan y sus paradas; usarlo dos veces en el mismo viaje suma `uses` una sola vez;
  - las paradas copiadas llevan `sourcePlan`, las notas con «qué hacer» y el consejo, y el traslado a la siguiente;
  - un `viewer` o `spender` del viaje, 403;
  - borrar la cuenta del autor borra su plan publicado y sus medios; las paradas copiadas en otros viajes se quedan (con `sourcePlan` apuntando a un plan que ya no está: la app no enseña sus fotos).
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera las migraciones.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(planes): revisión, avisos y usar un plan en un viaje`.

### Task 8: `guardados`: planes, lugares y listas

**Files:**
- Create: `apps/api/src/modules/guardados/**`, migración, tests.
- Modify: `apps/api/drizzle.config.ts`, `apps/api/src/app.ts`, `app.int.test.ts`; el fake de `SavedPlans.isSaved` de la tarea 5 pasa a ser el real.

**Interfaces:**
- Consumes: tareas 2 y 5 (`getPublicPlan` para copiar los datos de un lugar).
- Produces: tablas `guardados.saved_plans`, `saved_places`, `lists`, `list_items` (spec §6.3); `SavedPlans.isSaved(profileId, planId)`; suscriptores `AccountDeleted`, `TripDeleted` (listas de grupo → «Solo yo» de su creador) y `MemberLeft` (deja de verla).
- [ ] **Step 1: tests que fallan:**
  - guardar dos veces el mismo plan deja uno (`PUT` idempotente); guardar un plan `draft` ajeno, 404;
  - guardar un lugar copia nombre, tipo, barrio y coordenadas; si el plan se borra, el lugar sigue;
  - una lista de grupo la ve y edita otra persona del viaje; tras salir del viaje, 404; borrar el viaje la deja como `private` de su creador;
  - un plan o lugar puede estar en dos listas; borrar un lugar lo quita de las listas;
  - `isSaved` da `true` para un plan `hidden` guardado (lo usa la tarea 5).
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y genera la migración.
- [ ] **Step 4:** en verde, `test:int`, `contracts:generate`.
- [ ] **Step 5: commit:** `feat(guardados): planes, lugares y listas`.

### Task 9: Planes de partida y cuentas revisoras

**Files:**
- Create: `contenido/planes/**` (traído de la rama `contenido-planes` con `git checkout contenido-planes -- contenido/planes`), `apps/api/src/modules/planes/scripts/seed-plans.ts`, `set-reviewer.ts`, `.github/workflows/revisores.yml`.
- Modify: `package.json` raíz (script `validar:planes` = `node contenido/planes/validar.mjs`), `.github/workflows/ci.yml` (paso que lo ejecuta en el trabajo rápido), `.github/workflows/deploy.yml` (paso `pnpm --filter @app/api seed:planes` tras `db:migrate` en staging y en producción), `apps/api/package.json` (scripts `seed:planes` y `set-reviewer`).

**Interfaces:**
- Consumes: tareas 5 y 7.
- Produces:
  - `seedPlans(deps, files: PlanFile[])`: por cada JSON válido, crea o actualiza un plan de autoría `app` con `slug = id`, publicado y destacado, en una versión nueva solo si el contenido cambió (si no, no hace nada); lo mete en la búsqueda;
  - `setReviewer(deps, email, on: boolean)`: busca el perfil por correo con la API pública de `perfil`/`identidad` y lo añade o quita de `reviewers`;
  - `revisores.yml`: `workflow_dispatch` con entradas `entorno` (`staging`|`production`) y `correo`, y `on` (`true`|`false`), con el `environment` de GitHub correspondiente y su `DATABASE_URL`.
- [ ] **Step 1: tests que fallan:** cargar los seis dos veces deja seis planes y una sola versión cada uno; cambiar un texto y volver a cargar crea la versión 2; un JSON que no pasa el esquema hace fallar el script sin escribir nada; `setReviewer` con un correo que no existe falla con un mensaje claro.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** antes de terminar, comprueba con fuentes actuales la frase del cierre de las pirámides de Teotihuacán en `ciudad-de-mexico-4-dias.json` (abril de 2026) y corrígela o quítala; anota la fuente en su `fuentes`.
- [ ] **Step 4:** `pnpm validar:planes` en verde; el autor de los planes de partida se pinta con el nombre de la constante de configuración de la app (no se escribe «TravelTrovel» a mano).
- [ ] **Step 5: commit:** `feat(planes): planes de partida y cuentas revisoras`.

### Task 10: App: explorar sin cuenta, Descubrir y Buscar

**Files:**
- Create: `apps/mobile/src/features/planes/{api,hooks,DiscoverScreen,SearchScreen,FiltersScreen,PlanCard}.tsx` (+ tests); rutas `app/explorar.tsx`, `app/buscar.tsx`, `app/filtros.tsx`, `app/necesitas-cuenta.tsx`.
- Modify: `app/(tabs)/descubrir.tsx`, la pantalla de Entrar («Explorar planes sin cuenta»), `SessionGuard` o el layout para dejar públicas estas rutas, `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tarea 2 (contratos); la maqueta hasta que esté la tarea 5.
- Produces: `usePlans(query)`, `usePlan(planId)`, `PlanCard`, `useIsGuest()`; la ruta `necesitas-cuenta` con `planId` y la acción que se quería hacer.
- [ ] **Step 1: tests que fallan:** sin sesión, Entrar enseña «Explorar planes sin cuenta» y lleva a Descubrir con la barra de invitado (Descubrir y «Entrar»); Descubrir pinta destacados y filas por categoría con los planes de la maqueta; las fichas de categoría filtran; buscar sin resultados enseña `SinResultados` con «Quitar filtros» y «Crear mi propio itinerario»; los filtros de duración y estilo cambian la consulta; sin red, Descubrir y Buscar dicen que necesitan conexión.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `descubrir`, `buscar`, `filtros`, `sin-resultados`.
- [ ] **Step 4: commit:** `feat(app): descubrir y buscar planes, también sin cuenta`.

### Task 11: App: ficha del plan, tarjeta de parada, galería, visor y vídeo

**Files:**
- Create: `apps/mobile/src/features/planes/{PlanScreen,StopCardScreen,PlanGalleryScreen,PlanWithPhotosScreen}.tsx`, `apps/mobile/src/features/medios/{VideoPlayer,MediaCarousel}.tsx` (+ tests); rutas `app/planes/[planId]/index.tsx`, `galeria.tsx`, `parada/[stopId].tsx`, `con-fotos.tsx`.
- Modify: `VisorFoto` existente de medios para aceptar medios de plan y vídeo; `comparar.json`, maqueta, `es.json`; `package.json` (`expo-video`).

**Interfaces:**
- Consumes: tarea 10.
- Produces: `MediaCarousel({ media, onOpen })` y `VideoPlayer({ uri, headers?, poster })`, que también usa la tarea 18.
- [ ] **Step 1: tests que fallan:** la ficha pinta título, autor, días, paradas, nivel de precio, resumen, para quién, ritmo, mejor época, presupuesto si lo hay, «Qué incluye» solo con lo verdadero, consejos, el itinerario con excursión y la etiqueta «Rincón»; sin fotos, la portada con la ciudad; sin sesión, el aviso del boceto 100 y «Crear cuenta para guardarlo»; la tarjeta de parada pinta horario, duración, precio, consejo y cómo llegar, sin «Reservar»; la galería agrupa por día, por lugar y vídeos; el visor dice «Foto de <autor del plan> · <mes>» y no tiene «Denunciar foto»; el vídeo se reproduce con su portada; «Ver con fotos» abre la vista con carrusel por parada; un plan `hiddenByAuthor` enseña el aviso de que el autor lo retiró.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `plan-gratis`, `plan-gratis-invitado`, `parada-plan`, `galeria-plan`, `galeria-lugar`, `visor-plan`.
- [ ] **Step 4: commit:** `feat(app): ficha del plan con fotos y vídeos`.

### Task 12: App: guardar y Guardados

**Files:**
- Create: `apps/mobile/src/features/guardados/**` (api, hooks, `SavedScreen` con pestañas, `NewListScreen`, `ListScreen`, tests); rutas `app/planes/[planId]/guardado.tsx`, `app/guardados/listas/nueva.tsx`, `listas/[listId].tsx`.
- Modify: `app/(tabs)/guardados.tsx`; `features/sinconexion` (la descarga por adelantado incluye los planes guardados y sus miniaturas con wifi); botón de guardar lugar en la tarjeta de parada; `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tareas 10 y 11.
- Produces: `useSavedPlans()`, `useToggleSavedPlan(planId)`, `useSavedPlaces()`, `useLists()`.
- [ ] **Step 1: tests que fallan:** guardar enseña `GratisAnadido` con «Ver en Mis planes» y «Seguir explorando»; sin sesión, guardar lleva a `NecesitasCuentaGratis`; Guardados tiene Planes, Lugares y Listas; una lista nueva «Solo yo» y otra «Con mi grupo de viaje» (eligiendo el viaje); «Pública en mi perfil» no sale; con el móvil sin red y la app vuelta a abrir, el plan guardado se abre entero desde la caché.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `guardados`, `guardados-lugares`, `guardados-listas`, `nueva-lista`, `plan-guardado`, `necesitas-cuenta-gratis`.
- [ ] **Step 4: commit:** `feat(app): guardar planes y lugares, y listas`.

### Task 13: App: añadir un plan a un viaje y «Añadir a mi día»

**Files:**
- Create: `apps/mobile/src/features/planes/{UsePlanScreen,AddToMyDaySheet}.tsx` (+ tests); ruta `app/planes/[planId]/usar.tsx`.
- Modify: la ficha del viaje (`FichaViaje`: línea «<plan> · Plan de <autor>» que abre el plan); `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tareas 10–11; contrato de `usar/opciones`.
- [ ] **Step 1: tests que fallan:** se elige un viaje y solo se ofrecen sus `startDays`; un viaje sin días que quepan explica el motivo y ofrece «Nuevo viaje a <ciudad>», que pide la fecha de llegada; `destinationMismatch` enseña «Este plan es de <ciudad>: no encaja con ese destino» y deja seguir; al terminar se va al plan del viaje; «Añadir a mi día» desde la tarjeta de parada pide viaje y día.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `usar-plan` y `ficha-viaje`.
- [ ] **Step 4: commit:** `feat(app): usar un plan en un viaje`.

### Task 14: App: publicar en cuatro pasos

**Files:**
- Create: `apps/mobile/src/features/planes/publish/{ChooseTripScreen,DetailsScreen,StopsScreen,StopEditor,ReviewScreen,SentScreen}.tsx` (+ tests); rutas `app/publicar/index.tsx`, `[planId]/detalles.tsx`, `paradas.tsx`, `revisar.tsx`, `enviado.tsx`.
- Modify: Perfil (entrada a Mis planes publicados y a «Crear un plan»), `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: contratos de `mis-planes`.
- Produces: `useDraft(planId)` con guardado en el servidor al avanzar (`PUT .../borrador` con `step`).
- [ ] **Step 1: tests que fallan:** el paso 1 lista solo los viajes que organizo con paradas, y uno con plan dice «Editar el plan»; no pinta el aviso de datos fiscales; el paso 2 pinta «Gratis» con el texto del boceto 105 y el aviso «Tus fotos no se publican hasta que las elijas»; «Mostrar mi gasto real como presupuesto» enseña la cifra; el paso 3 lista las paradas por día con «Consejo añadido» / «Falta tu consejo», permite ordenar, quitar y editar tipo, barrio, nivel de precio, «qué hacer», consejo y «Rincón», y «Volver a cargar desde el viaje»; el paso 4 enseña la vista previa, los avisos y la casilla exacta, y «Publicar plan» lleva a `ExitoRevision`; «Guardar como borrador» vuelve a Mis planes.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `publicar-1`, `publicar-2`, `publicar-3`, `publicar-4`, `enviado-revision`.
- [ ] **Step 4: commit:** `feat(app): publicar un plan desde un viaje`.

### Task 15: App: álbum de la parada, elegir qué se publica, personas y difuminar

**Files:**
- Create: `apps/mobile/src/features/planes/publish/{StopAlbumScreen,ChooseMediaScreen,PeopleScreen,BlurScreen}.tsx`, `apps/mobile/src/features/medios/{blur,pickVideo}.ts` (+ tests); rutas `app/publicar/[planId]/parada/[stopId].tsx`, `elegir/[stopId].tsx`, `personas/[mediaId].tsx`, `difuminar/[mediaId].tsx`.
- Modify: `package.json` (`@shopify/react-native-skia`, `expo-video-thumbnails`), `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tareas 3 y 14.
- Produces: `pickVideo(): Promise<{ uri, durationSeconds, width, height, size } | { error: "tooLarge" | "tooLong" } | null>`; `renderBlurred(uri, strokes: { x, y, radius }[]): Promise<string>` (JPEG nuevo, sin metadatos con el recorrido de la fase 5).
- [ ] **Step 1: prueba de viabilidad en el iPhone** (antes de escribir la pantalla): con Expo Go, `@shopify/react-native-skia` dibuja una foto, difumina un círculo tocado y guarda el resultado como JPEG; `pickVideo` con `H264_1280x720` devuelve un vídeo de 720p desde uno 4K. Si alguna de las dos falla, para y avisa al controlador.
- [ ] **Step 2: tests que fallan:** el álbum de la parada (`EditarMediaParada`) pinta «Hasta 12 fotos y 1 vídeo de 30 s por parada. Solo se publica lo que eliges: tus demás fotos siguen privadas.» y la primera es la portada; `ElegirFotosPublicar` filtra Todas / Elegidas / Sin elegir / Personas y su botón dice «Publicar N fotos»; marcar una foto con personas abre `FotoConPersonas` con las tres opciones; «Difuminar caras» abre la herramienta (tocar y arrastrar, deshacer, vista previa, guardar), sube la foto difuminada al borrador y la selección queda con `people: "blurred"`; «No publicar esta foto» la quita de la selección; «Publicar tal cual» deja `people: "permission"`; un vídeo con personas solo ofrece «No publicar» o «Tengo permiso»; un vídeo de más de 30 s o (en Android) de más de 50 MB se rechaza con su texto.
- [ ] **Step 3:** comprueba que fallan; implementa; en verde.
- [ ] **Step 4:** `comparar` de `album-parada-creador`, `elegir-fotos-publicar`, `foto-con-personas`.
- [ ] **Step 5: commit:** `feat(app): elegir qué se publica y difuminar`.

### Task 16: App: Mis planes publicados, corregir y versión nueva

**Files:**
- Create: `apps/mobile/src/features/planes/mine/{MyPlansScreen,RejectedScreen,FixPlanScreen,NewVersionScreen,RulesScreen}.tsx` (+ tests); rutas `app/mis-planes/index.tsx`, `[planId].tsx`, `[planId]/corregir.tsx`, `normas.tsx`.
- Modify: avisos (`plan_approved` y `plan_rejected` abren Mis planes), `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tareas 14 y 15.
- [ ] **Step 1: tests que fallan:** cada plan con su estado y su línea (borrador con «paso N de 4», en revisión, publicado, rechazado con «Hay que corregir N cosas», oculto con su fecha); sin «ventas»; rechazado enseña los motivos con sus paradas y fotos, «Ver las normas de la comunidad» y «Corregir y reenviar»; «Ocultar» y «Mostrar»; editar un publicado avisa de que la versión publicada sigue a la vista hasta aprobar la nueva; las normas pintan el texto del boceto 63.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `planes-publicados`, `plan-rechazado`, `corregir-plan`, `editar-plan`, `normas`.
- [ ] **Step 4: commit:** `feat(app): mis planes publicados`.

### Task 17: App: Revisar planes

**Files:**
- Create: `apps/mobile/src/features/planes/review/{ReviewQueueScreen,ReviewPlanScreen,RejectSheet}.tsx` (+ tests); rutas `app/revision/index.tsx`, `[planId].tsx`.
- Modify: Perfil («Revisar planes» solo si `GET /v1/revision/planes` no da 404; se pide una vez por sesión), `es.json`.

**Interfaces:**
- Consumes: tarea 11 (la ficha se reutiliza para enseñar el plan enviado).
- [ ] **Step 1: tests que fallan:** un no revisor no ve la entrada; la cola va del más antiguo al más nuevo; el plan se ve como lo verá el viajero, con las fotos marcadas «con permiso» o «difuminada»; «Aprobar» lo saca de la cola; «Rechazar» exige al menos un motivo, deja marcar paradas y fotos y una nota; «Destacar» en un publicado.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3: commit:** `feat(app): revisar planes`.

### Task 18: App: itinerario con fotos, diario del viaje y añadir recuerdo

**Files:**
- Create: `apps/mobile/src/features/medios/{DiaryScreen,AddMemoryScreen,memories}.tsx` (+ tests); rutas `app/viajes/[tripId]/diario/index.tsx`, `nuevo.tsx`.
- Modify: `apps/mobile/src/features/viajes` (conmutador Compacto / Con fotos en el plan del viaje, recibe por prop las fotos por parada), la ruta del plan del viaje (compone `mediaByStop` de medios y los medios del plan de origen de `planes`), la ficha del viaje (fila «Diario del viaje · N fotos y M vídeos del grupo»), la subida de fotos de la fase 5 (gana `memoryId`), `comparar.json`, maqueta, `es.json`.

**Interfaces:**
- Consumes: tareas 3, 4 y 11 (`MediaCarousel`, `VideoPlayer`).
- [ ] **Step 1: tests que fallan:** «Con fotos» pinta cada parada con su carrusel, duración, precio, consejo y traslado, y la cabecera del día con paradas, fotos y vídeos; una parada copiada de un plan enseña también las fotos del plan; el diario agrupa por día con autor, hora, parada y nota; «Añadir recuerdo» hace la foto con la cámara o la elige de la galería, propone la parada por hora y ubicación (la colocación de la fase 5) y deja cambiarla, y «Compartir con los N viajeros» apagado lo guarda privado; un recuerdo con vídeo usa `pickVideo`.
- [ ] **Step 2:** comprueba que fallan; implementa; en verde.
- [ ] **Step 3:** `comparar` de `timeline-con-fotos`, `diario-viaje`, `anadir-recuerdo`, `ficha-viaje`.
- [ ] **Step 4: commit:** `feat(app): itinerario con fotos y diario del viaje`.

### Task 19: Maestro, checklist, despliegue a staging, prueba y cierre (con el usuario)

**Files:**
- Create: `apps/mobile/e2e/planes.yaml`, `publicar.yaml`, `diario.yaml`; `docs/fases/fase-6a-checklist.md`.
- Modify: `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§9 y §10 según el §8 del diseño).

- [ ] **Step 1:** flujos de Maestro (sin ejecutar; `lint:maestro` en verde) y cambios al spec de arquitectura.
- [ ] **Step 2:** checklist con los 16 criterios del spec §7, su evidencia (fichero de test o prueba en el móvil), los Rulings de la ejecución y los pendientes.
- [ ] **Step 3:** PR de `fase-6a` a `main`; CI en verde. **El usuario mergea.**
- [ ] **Step 4:** tras el despliegue automático a staging (que carga los planes de partida): prueba de humo `GET /v1/planes` sin sesión (seis planes) y `GET /v1/planes?q=lisboa`; `revisores.yml` contra staging con el correo de la cuenta de prueba del usuario.
- [ ] **Step 5:** prueba en el móvil con el usuario por túnel: criterios 2–15, incluido publicar con una foto difuminada y un vídeo de iPhone, revisar y aprobar, y descargar de R2 el vídeo publicado para comprobar que no tiene ubicación.
- [ ] **Step 6:** con el sí del usuario: `revisores.yml` contra producción, etiqueta `v0.7.0` (que carga los planes de partida en producción) y prueba de humo de producción.

---

## Autorrevisión

1. **Cobertura del spec:** §2.1 → T1; §2.2–§2.3 → T5, T10; §2.4 → T5, T11; §2.5 → T10; §2.6 → T8, T12; §2.7 → T7, T13; §2.8 → T6, T14, T15; §2.9 → T6, T7, T16; §2.10 → T7, T17; §2.11 → T9; §2.12 → T3, T4, T6, T15; §2.13 → T4, T7, T18; §2.14 → T4, T18; §4 antiobjetivos → Foco de revisión 1, 2, 5 y tests de T6; §6.2–§6.5 → T3–T9; §7 criterios → T19 con evidencia en cada tarea; §8 → T19.
2. **Tipos:** `PlanMediaStore` y `TripMediaSource` (T4) los usan T6 y T7; `SearchIndex` (T5) lo usa T7 y T9; `SavedPlans.isSaved` (T8) sustituye al fake de T5; `startDaysThatFit` (T7) alimenta `usar/opciones` (T13); `MediaCarousel`/`VideoPlayer` (T11) los usa T18; `pickVideo` (T15) lo usa T18.
3. **Foco de revisión:** cada línea tiene su test en T5, T3, T7, T6 y T4.
