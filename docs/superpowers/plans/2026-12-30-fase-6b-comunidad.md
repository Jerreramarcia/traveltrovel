# Fase 6b · Comunidad: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que el catálogo dé confianza. Para eso, la fase añade:
- reseñas de quien viajó con el plan;
- el perfil público del creador;
- la insignia «Plan probado», decidida con pruebas;
- denuncias con una bandeja de moderación;
- listas públicas.

**Arquitectura:**
1. Una tarea de deuda de la 6a y la 6c.
2. La API:
   - un módulo nuevo `comunidad`, con reseñas, creadores ocultos, denuncias, moderación y avisos de cambio;
   - cambios en `planes`: insignia, estado `removed`, copia de la nota, búsqueda y enlace al autor;
   - cambios en `perfil` (página de creador), `guardados` (listas `public`), `medios` (`placedBy` y fotos de reseña) y `notificaciones` (tipos nuevos y el aviso «¿Qué tal fue?» con un cron del Worker).
   - Todo cruza módulos por puertos cableados en `app.ts` y por eventos.
3. La app:
   - la maqueta;
   - la pregunta de personas y el difuminado sacados a `medios`;
   - las pantallas nuevas, que siguen sus bocetos;
   - los huecos que la 6a dejó comentados.
4. El cierre: checklist, comparación con los bocetos y cambio al spec de arquitectura.

**Tecnología:**
- API: Hono y `@hono/zod-openapi` en Cloudflare Workers, Drizzle y Neon Postgres, R2, Cron Triggers de Workers (gratis).
- App: Expo SDK 58, Expo Router, TanStack Query, `@shopify/react-native-skia` (ya instalado).
- No se instala ningún paquete nuevo.

**Spec:** `docs/superpowers/specs/2026-12-30-fase-6b-comunidad-design.md`. Deriva de `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md` y de `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`.

## Restricciones globales

**Alcance** (spec §2, §3)
- Entra lo de §2 del spec. Fuera:
  - «Seguir» a creadores o listas;
  - responder o votar reseñas;
  - mensajes;
  - moderación automática y recurso formal;
  - avatares;
  - todo lo de pago y lo de fechas (fases 7, 8 y 9).
- Los textos de los bocetos que hablan de compras se adaptan a los planes gratis (spec §2.4.7).

**Reglas que fija el spec, literales**
- **Quién reseña** (spec §2.2.1):
  - miembro con cuenta de un viaje con fila en `planes.plan_uses` para ese plan, con rol `organizer`, `traveler` o `spender`, y nunca `viewer` ni `guest`;
  - el viaje ha empezado: su `startDate` ya ha llegado en su `timeZone`;
  - si salió del grupo (`leftAt`), solo cuenta si salió el día de inicio o después;
  - nunca el autor del plan;
  - una reseña por persona y plan.
  - Se comprueba al crear. Editar no lo vuelve a comprobar, y la reseña guarda la copia del viaje: `tripStartDate`, `tripEndDate` y `tripTimeZone`.
- **Reseña** (spec §2.2.3):
  - estrellas de 1 a 5, obligatorias;
  - etiquetas de `REVIEW_TAGS`;
  - texto de 1000 caracteres como máximo, en texto plano;
  - 6 fotos como máximo y ningún vídeo.
  - Textos de las estrellas: 1 «Malo», 2 «Flojo», 3 «Bien», 4 «Muy bueno», 5 «Excelente».
  - Textos de las etiquetas: «Horarios exactos», «Precios al día», «Fácil de seguir», «Muy bien elegido» y «Poco realista».
- **Reseña oculta** (spec §2.2.5):
  - no se edita;
  - si su autor la borra, se vacían el texto, las etiquetas y las fotos, pero la fila queda con `status = "hidden"` y `deletedByAuthor = true`;
  - esa persona ya no puede reseñar ese plan (409 `ALREADY_REVIEWED`).
- **Nota** (spec §2.2.7):
  - la media de las estrellas de las reseñas `visible`, redondeada a 1 decimal solo al mostrarla;
  - `null` si no hay reseñas.
- **«Mejor valorados»** (spec §6.3):
  - primero los planes con `ratingCount >= 3`, por `ratingAvg` descendente y después por `ratingCount` descendente;
  - después el resto, por `uses` descendente.
- **Filtro de nota:** «Valoración de 4,5 o más» es `ratingAvg >= 4.5`, con `ratingCount >= 1`.
- **Perfil** (spec §2.3.1):
  - tiene página quien tiene al menos un plan publicado y visible, o «Perfil público» encendido;
  - `@usuario`, ciudad, bio y listas públicas solo salen con «Perfil público» encendido;
  - «Dónde ha estado» se cuenta solo con las ciudades y los países de sus planes publicados.
- **Insignia** (spec §2.4):
  - la pide el autor por versión (`badgeRequested`) y la revisora la decide aparte del plan;
  - una versión nueva la conserva salvo que la revisora la quite;
  - los planes de la app no la piden.
- **`placedBy`** (spec §2.4.3): `gps`, `time` o `manual`. Nunca se guardan coordenadas. Lo anterior a la 6b es `null` y cuenta como `manual`.
- **Denuncias** (spec §2.5):
  - solo con cuenta;
  - una por persona y cosa: repetirla devuelve la existente con 200;
  - texto de 500 caracteres como máximo;
  - **nunca** sale quién denunció, ni en la app ni en la API para el autor;
  - nada se oculta solo.
- **Plan retirado:** `removed` no lo puede deshacer su autor con «Mostrar». Solo vuelve con una versión nueva aprobada.
- **Foto quitada por moderación:** la tabla `planes.blocked_media (plan_id, source_media_id)` impide volver a copiarla.
- **Cuenta borrada** (spec §2.7):
  - se borran sus reseñas (con sus fotos), sus denuncias y sus ocultaciones, y la nota se recalcula;
  - sus fotos copiadas en planes de otras personas (`plan_media.sourceMediaId` de sus fotos) se quitan de todas las versiones, también de R2;
  - el creador del plan recibe el aviso.
- **Textos que fija el spec:**
  - «Solo pueden reseñar quienes viajaron con este plan»;
  - «¿Qué tal fue <plan>?»;
  - «Una persona del equipo lo revisará. El creador no sabrá quién ha denunciado.»;
  - «Hemos retirado <cosa> por <motivo>»;
  - «Hemos revisado tu denuncia»;
  - «Se han quitado N fotos de <plan> porque su autora borró su cuenta»;
  - «Tu perfil pasará a ser público».

**API**
- Cada ruta nueva lleva su contrato en `@app/contracts`. Después de registrar las rutas: `pnpm contracts:generate`.
- Migraciones solo hacia delante, con `pnpm --filter @app/api db:generate`. Las columnas nuevas admiten nulo o llevan un valor por defecto.
- El esquema nuevo `comunidad` se añade a `schemaFilter` en `apps/api/drizzle.config.ts`.
- Los módulos hablan por puertos cableados en `apps/api/src/app.ts` y por eventos del bus (`deps.events`). Nunca leen tablas ajenas. `pnpm boundaries` sigue en verde.
- Cada flujo nuevo tiene su caso en `apps/api/src/app.int.test.ts`.
- `createDb` va con `max: 1`: se autoriza y se piden los datos de otros módulos antes de `withTransaction`.
- **Límites:**
  - por perfil y por minuto, con los bindings que ya existen (`RATE_LIMIT_5` y `RATE_LIMIT_30`; ninguno nuevo):
    - crear reseña, crear denuncia y crear aviso de cambio: 5 por 60 s;
    - subir foto de reseña: 30 por 60 s;
  - además, un tope diario contado en la base de datos: 20 reseñas, 30 denuncias y 30 avisos por perfil en 24 h, con 429 `RATE_LIMITED`.
  - Las políticas nuevas entran en `apps/api/src/rate-limit-policies.test.ts`.
- Tests de integración solo contra un Postgres desechable de Docker:
  1. `docker run -d --rm --name tt-pg-<tarea> -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app -p 554<nn>:5432 postgres:18`
  2. `db:migrate` y después `test:int`, con `DATABASE_URL=postgres://app:app@localhost:554<nn>/app`.
  3. Parar el contenedor al acabar.

  Nunca contra el `.env.local` de la raíz, que es Neon staging. No se leen ni se imprimen `.env*` ni `.dev.vars`.

**App**
- **Bocetos:** cada pantalla nueva o tocada sigue su boceto de `disenos/`, con piezas de `@app/ui`. El aspecto se sigue; los datos son de ejemplo.
  - Bocetos de la fase: `PerfilPublico`, `Valorar`, `PlanProbado`, `Resenas`, `Denunciar` y `DenunciaEnviada`, más los huecos de `Plan`, `PlanGratis`, `Descubrir`, `Buscar`, `Filtros`, `Publicar2Gratis`, `VisorFoto` y `NuevaLista`.
  - Cada boceto nuevo se añade a `apps/mobile/comparar.json` y se comprueba con `pnpm --filter @app/mobile comparar <id>`.
  - Lo que en ellos es de pago o de otra fase no se pinta: precios, «Seguir», «Encaja con mis fechas».
- **Textos:**
  - van en `apps/mobile/src/locales/es.json`, en el espacio de nombres nuevo `comunidad` o en el de la pantalla que se toca;
  - en `en.json` solo si ese espacio ya existe allí;
  - mayúscula solo al principio.
- **Accesibilidad:**
  - zonas táctiles de 44 px o más;
  - las estrellas son botones con `accessibilityLabel` («4 estrellas, Muy bueno»);
  - `minHeight`, nunca altura fija con texto.
- **Navegación:**
  - para volver: `useGoBack(fallback)` o `router.dismissTo`;
  - Valorar y Denunciar con cambios usan `useConfirmDiscard`.
- **Fronteras:** una feature solo importa de otra su `index.ts`. La feature nueva es `apps/mobile/src/features/comunidad`.
- **Sin cuenta:** reseñas, perfil y listas públicas se ven. Escribir, valorar, denunciar u ocultar lleva a `necesitas-cuenta` (boceto 103).
- **Datos:** las query keys van por cuenta, con su `*CacheReset`.
- **Maqueta:** cubre lo nuevo, y `check:maqueta` queda en verde.

**Tareas**
- TDD.
- Al terminar cada tarea, en verde: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` y `pnpm format:check`.
- Lo que no quepa se apunta en `docs/fases/fase-6b-checklist.md`, sección «Pendiente», con su motivo.

**Git**
- La rama `fase-6b` sale de `main` y lleva mergeados el diseño y este plan (`fase-6b-diseno`).
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`, con la identidad de la config local y los trailers de la sesión.
- Necesitan el sí del usuario: etiquetar `v*`, hacer push de la rama, abrir la PR y ejecutar `revisores.yml` contra producción. El merge lo hace el usuario.

**Paralelo (opcional):**
- Las tareas 2 a 7 (API) van en orden.
- La tarea 8 (maqueta y piezas comunes) puede empezar tras la 2, con los contratos de las tareas siguientes según se vayan haciendo.
- Las tareas 9 a 13 (pantallas) van tras la 8 y tras la tarea de API de su contrato.

## Foco de revisión

1. **Viaje en otra zona horaria.** Un viaje a Tokio que empieza el 14 de octubre permite reseñar desde las 00:00 del 14 en Tokio, aunque en Madrid aún sea el 13. «¿Qué tal fue?» sale el día siguiente al `endDate`, también en Tokio, y una sola vez. Lo prueban las tareas 2 y 7.
2. **Dos peticiones a la vez.** Dos «Publicar reseña» del mismo perfil y plan dejan una sola reseña: una devuelve 201 y la otra 409 `ALREADY_REVIEWED`, porque hay un índice único `(plan_id, author_profile_id)`. Dos denuncias iguales a la vez dejan una sola fila. Lo prueban las tareas 2 y 5.
3. **El anonimato de quien denuncia.** Ninguna respuesta que vea el autor lleva el perfil de quien denunció: ni el aviso de retirada, ni Mis planes, ni la reseña. Solo `/v1/revision/denuncias` lo usa, y ni siquiera lo devuelve: agrupa y cuenta. Lo prueba la tarea 5.
4. **Un plan retirado y quien lo guardó o lo usó.** Quien lo guardó lo sigue viendo con el aviso de la 6a. Quien lo usó en un viaje conserva sus paradas, y sus reseñas siguen sin salir en ningún sitio público. «Mostrar» desde Mis planes responde 409. Lo prueban las tareas 3 y 5.
5. **Una foto copiada en dos versiones.** Quitarla por moderación o por cuenta borrada la quita de la versión publicada y de la versión en curso, borra sus ficheros de R2 una sola vez, y el siguiente envío no la vuelve a meter. Lo prueban las tareas 3 y 7.

---

## Estructura de archivos

```
packages/contracts/src/comunidad.ts  (+ test)          planes.ts perfil.ts guardados.ts medios.ts notificaciones.ts errors.ts index.ts
apps/api/src/modules/comunidad/{domain,application,infrastructure,http,testing}/…  index.ts
apps/api/src/modules/planes/{domain,application,infrastructure,http}/…            # insignia, removed, nota, búsqueda, blocked_media
apps/api/src/modules/perfil/application/creator-page.ts  http/routes.ts
apps/api/src/modules/guardados/{domain,application,infrastructure,http}/…         # public
apps/api/src/modules/medios/{application,infrastructure,http}/…                   # placedBy, review media
apps/api/src/modules/notificaciones/{domain,application}/…                        # tipos nuevos
apps/api/src/app.ts  main.ts  wrangler.jsonc  drizzle.config.ts  app.int.test.ts  rate-limit-policies.test.ts
apps/mobile/src/maqueta/comunidad.ts  (+ server.ts, fixtures.ts, planes.ts, guardados.ts)
apps/mobile/src/features/medios/people/  PeopleSheet.tsx  BlurScreen.tsx  index.ts   # sacados de planes/publish
apps/mobile/src/features/comunidad/  api.ts hooks.ts index.ts testing.tsx ComunidadCacheReset.tsx
  ReviewsScreen.tsx  RateScreen.tsx  ReviewCard.tsx  Stars.tsx  RatingSummary.tsx
  CreatorScreen.tsx  VerifiedScreen.tsx  VerifiedTag.tsx
  ReportScreen.tsx  ReportSentScreen.tsx  HiddenCreatorsScreen.tsx  StopNoticeSheet.tsx
  moderation/ModerationQueueScreen.tsx  moderation/ModerationItemScreen.tsx
apps/mobile/app/planes/[planId]/resenas.tsx  valorar.tsx  denunciar.tsx  denuncia-enviada.tsx
apps/mobile/app/creadores/[profileId].tsx  perfil/[username].tsx  plan-probado.tsx  listas/[listId].tsx
apps/mobile/app/revision/denuncias/index.tsx  [targetKey].tsx  apps/mobile/app/ajustes/creadores-ocultos.tsx
docs/fases/fase-6b-checklist.md
```

---

### Task 1: Deuda de la 6a y la 6c

**Files:**
- Modify (según cada punto): `apps/mobile/src/features/{medios,planes,viajes}/**`, `apps/api/src/modules/{planes,medios}/**`, `apps/mobile/e2e/contar-toques.mjs`, `tooling/**/lint-maestro*`, `docs/fases/fase-6a-checklist.md`, `docs/fases/fase-6c-checklist.md`.
- Create: `docs/fases/fase-6b-checklist.md`, con las secciones «Criterios», «Pruebas en el móvil», «Decisiones de la ejecución» y «Pendiente».

**Interfaces:**
- Produces: `planes` escucha `viajes.TripDeleted` y borra sus filas de `plan_uses` sin bajar `plans.uses`; la tarea 2 cuenta con ello.
- Produces: el borrador acepta `If-Match: <updatedAt>` en `PUT /v1/mis-planes/{planId}/borrador` y responde 412 `PRECONDITION_FAILED` (código nuevo en `errors.ts`) si no coincide. La app, al recibirlo, recarga el borrador y avisa con el `Toast` de la 6c.

Puntos de spec §2.1, en este orden. Los contadores del perfil se marcan «→ 6b, tarea 4» y no se tocan aquí.

- [ ] **Step 1: tests que fallan, uno por punto:**
  - **Lo que nota el usuario:**
    - una foto publicada que se mueve de parada en el viaje sigue en su parada nueva al enviar la versión nueva, y no desaparece de ninguna;
    - volver a difuminar una foto que solo existe difuminada parte de la copia difuminada del plan, en lugar de dar 404;
    - el candado «Solo tú» sale en el visor, en la hoja de personas y en la vista previa del paso 4;
    - un borrador con fotos «Solo tú» en `selection` hace que el paso 4 las liste en «Te falta» con el texto de la 6c;
    - un resumen o una categoría que el autor ha vaciado siguen vacíos en la siguiente visita, porque el borrador guarda `summaryTouched` y `categoriesTouched`;
    - un recuerdo en cola fallado para siempre se puede abrir y editar, y «Quitar» pregunta antes de perder la nota;
    - sin red, las acciones del visor y las filas de la ficha del viaje muestran el motivo como texto visible, no solo en la pista de accesibilidad.
  - **Robustez:**
    - `If-Match` en el borrador, como en Interfaces;
    - la búsqueda con sesión limita por perfil y sin sesión por IP;
    - `use_requests` con una clave de más de 24 h se puede reutilizar, y las filas caducadas se borran al insertar (`DELETE … WHERE created_at < now() - interval '24 hours'`, limitado a 100 filas);
    - una clave cuyo `response` sigue vacío tras 2 min se considera abandonada y se reintenta;
    - `TripDeleted` borra las filas de `plan_uses` de ese viaje y `uses` no cambia;
    - los reintentos pasajeros se cuentan por ventana de 75 s, no por número absoluto.
  - **Código:**
    - cero consejos en `PlanScreen` y en `ReviewPlanScreen`;
    - dejar de guardar un plan sin red;
    - «y» → «e» con «hia», «hie», «hio» y «hiu» (`y hielo` se queda en «y»);
    - el contador de toques sale con 2 cuando falta el archivo, y `lint-maestro` entra en `e2e/comun`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. La migración, si hace falta (`summary_touched`, `categories_touched`), es la primera de la fase.
- [ ] **Step 4:** crea `docs/fases/fase-6b-checklist.md`, y marca en las checklists de la 6a y de la 6c lo resuelto y lo que pasa a la 6b.
- [ ] **Step 5:** en verde, incluido `test:int` en Docker.
- [ ] **Step 6: commit:** `chore(fase-6b): deuda de la 6a y la 6c`.

### Task 2: API `comunidad`: reseñas, nota y creadores ocultos

**Files:**
- Create: `packages/contracts/src/comunidad.ts` (+ test); export en `index.ts`. Códigos nuevos en `errors.ts`: `REVIEW_NOT_ALLOWED` y `ALREADY_REVIEWED`.
- Create: `apps/api/src/modules/comunidad/`:
  - `domain/review.ts` (+ test);
  - `domain/eligibility.ts` (+ test);
  - `application/ports.ts`;
  - `application/review-use-cases.ts` (+ test);
  - `application/hidden-creators.ts` (+ test);
  - `application/review-repository.ts` y `review-repository.contract.ts`;
  - `infrastructure/schema.ts`, `in-memory-review-repository.ts` (+ test) y `drizzle-review-repository.ts` (+ `.int.test.ts`);
  - `http/routes.ts` (+ test);
  - `testing/{fakes,setup}.ts`;
  - `index.ts`.
- Modify: `apps/api/src/app.ts` (`AppDeps.reviewRepository`, puertos y rutas), `main.ts`, `drizzle.config.ts`, `app.int.test.ts`, `rate-limit-policies.test.ts`, la migración nueva y el cliente generado.
- Modify (fotos de reseña): `apps/api/src/modules/medios/` (escritor de fotos de reseña sobre `FileStorage`, con el mismo recorrido sin metadatos que `uploadDraftPhotoRoute`).

**Interfaces:**
- **Contratos** (`comunidad.ts`):
  - `REVIEW_TAGS = ["exact_times", "current_prices", "easy_to_follow", "well_chosen", "unrealistic"] as const`.
  - `ReviewSchema`: `{ id, planId, author: { name, profileLink: ProfileLink | null }, stars: 1..5, tags: ReviewTag[], text: string | null, media: ReviewMedia[], tripMonth: "YYYY-MM", edited: boolean, mine: boolean, createdAt }`.
    - `ProfileLink = { username: string | null; profileId: string }`.
    - `ReviewMedia = { id, width, height }`. Se sirve en `GET /v1/resenas/{reviewId}/fotos/{mediaId}/{variant}` (`main` o `preview`), sin sesión mientras la reseña sea `visible`.
  - `RatingSummarySchema`: `{ average: number | null, count: number, histogram: { 1: n, 2: n, 3: n, 4: n, 5: n } }`.
  - `ReviewPermissionSchema`: `{ allowed: boolean, reason: "no_session" | "not_traveled" | "not_started" | "author" | "already" | null, trip: { tripId, startDate, endDate } | null, myReviewId: string | null }`.
  - `listReviewsRoute`: `GET /v1/planes/{planId}/resenas?filter=all|photos&limit&cursor` → `{ summary, permission, reviews, nextCursor }`. Sesión opcional. Orden «Más recientes»: `createdAt` descendente y luego `id`.
  - `uploadReviewPhotoRoute`: `POST /v1/planes/{planId}/resenas/fotos`, multipart `{ id: uuid, file: JPEG sin metadatos, people: "none" | "blurred" | "permission" }` → 201 `{ mediaId }`. Queda pendiente 24 h, solo para quien la subió.
  - `createReviewRoute`: `POST /v1/planes/{planId}/resenas`, con este cuerpo → 201 `Review`:
    ```
    { tripId, stars, tags, text,
      media: ({ kind: "trip", photoId, people: "none" | "permission" }
            | { kind: "upload", mediaId })[] }
    ```
    `media` lleva 6 elementos como máximo.
  - `updateReviewRoute`: `PATCH /v1/resenas/{reviewId}`, con el mismo cuerpo sin `tripId` → `Review`.
  - `deleteReviewRoute`: `DELETE /v1/resenas/{reviewId}` → 204.
  - `hiddenCreatorsRoutes`:
    - `GET /v1/creadores-ocultos` → `{ creators: { profileId, name }[] }`;
    - `PUT /v1/creadores-ocultos/{profileId}` → 204;
    - `DELETE /v1/creadores-ocultos/{profileId}` → 204.
- **Puertos** (`comunidad/application/ports.ts`):
  - `ReviewEligibility.tripsFor(profileId, planId): Promise<EligibleTrip[]>`.
    - `EligibleTrip = { tripId, startDate, endDate, timeZone, role, leftAt: string | null }`.
    - Lo compone `app.ts` con `planes` (los viajes de `plan_uses` del plan), `viajes` (fechas y zona horaria) y `grupo` (rol y `leftAt`). `comunidad` aplica la regla en `domain/eligibility.ts`.
  - `PlanFacts.of(planId): Promise<{ authorProfileId: string | null; visible: boolean; title: string } | null>`, sobre `planes`.
  - `ReviewMediaStore`:
    - `copyFromTrip(tripId, photoId, reviewId)`;
    - `attachUpload(mediaId, profileId, reviewId)`;
    - `serve(reviewId, mediaId, variant)`;
    - `deleteForReview(reviewId)`.

    Lo implementa `medios` con las claves `reviews/<reviewId>/<mediaId>/{main,preview}.jpg`.
  - `AuthorNames.nameOf(profileId)` y `ProfileLinks.linkOf(profileId): Promise<ProfileLink | null>`, sobre `perfil`.
- **Funciones puras** (`domain/eligibility.ts`):
  - `canReview(trips: EligibleTrip[], now: number, isAuthor: boolean): { allowed: true; trip: EligibleTrip } | { allowed: false; reason }`;
  - `localDate(now, timeZone): string`.
- **Eventos:**
  - `comunidad.ReviewCreated { planId, reviewId, planAuthorProfileId, planTitle }`;
  - `comunidad.PlanRatingChanged { planId, average: number | null, count: number }`, que se publica tras crear, editar las estrellas, borrar u ocultar.
- **Exporta** (`comunidad/index.ts`): `hiddenCreatorsOf(profileId): Promise<string[]>` para la tarea 3, y los tipos de los eventos.
- **Tablas** (esquema `comunidad`):
  - `reviews`, con un índice único `(plan_id, author_profile_id)`:
    ```
    id, plan_id, author_profile_id, trip_id, trip_start_date, trip_end_date, trip_time_zone,
    plan_version, stars, tags text[], text, status ('visible' | 'hidden'),
    deleted_by_author bool, created_at, edited_at
    ```
  - `review_media (id, review_id null hasta adjuntarla, uploader_profile_id, people, keys, width, height, position, created_at)`;
  - `hidden_creators (profile_id, hidden_profile_id, created_at)`, con PK compuesta.

- [ ] **Step 1: tests que fallan:**
  - **`canReview`:**
    - `traveler` con un viaje que empieza hoy en Tokio da permitido, a las 00:30 de Tokio, aunque sean las 17:30 del día anterior en UTC;
    - `viewer` da `not_traveled`, igual que `guest`;
    - `spender` da permitido;
    - `leftAt` antes del inicio da `not_traveled`, y `leftAt` el día de inicio da permitido;
    - un viaje que empieza mañana da `not_started`;
    - el autor da `author`.
  - **Casos de uso:**
    - crear guarda la copia del viaje y publica `ReviewCreated` y `PlanRatingChanged { average: 4, count: 1 }`;
    - una segunda reseña da `ALREADY_REVIEWED` (409);
    - 7 fotos dan 400;
    - un texto de 1001 caracteres da 400;
    - editar cambia las estrellas, marca `edited` y vuelve a publicar la nota;
    - borrar recalcula la nota a `null` cuando no queda ninguna;
    - una reseña `hidden` no se edita (404);
    - borrada por su autor, queda la marca, y crear otra da `ALREADY_REVIEWED`;
    - `listReviews` con `filter=photos` solo trae las que tienen fotos;
    - las reseñas de alguien que oculté no me salen;
    - `permission` da `no_session` sin sesión.
  - **Integración** (`app.int.test.ts`):
    - el viaje de un miembro usa un plan, se fija `startDate` hoy, y el miembro reseña con una foto del álbum del viaje;
    - la foto de la reseña se sirve sin sesión;
    - otro miembro con `viewer` recibe 403 `REVIEW_NOT_ALLOWED`;
    - dos `POST` en paralelo dejan una sola fila.
  - **Límites:** las políticas nuevas escalan a un binding que existe.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa:
  - el dominio, los repositorios (contrato, en memoria y Drizzle), los casos de uso, las rutas y los puertos en `app.ts`;
  - la regla de comprobar al crear: se pide `ReviewEligibility` antes de `withTransaction`, y dentro se inserta confiando en el índice único;
  - la nota se recalcula dentro de la misma transacción con `avg` y `count` sobre las `visible`;
  - las fotos `kind: "trip"` exigen que `photoId` sea del viaje `tripId` de la reseña, visible para quien reseña (el `private` de la 6c cuenta).
- [ ] **Step 4:** `pnpm contracts:generate`; en verde, incluido `test:int` en Docker.
- [ ] **Step 5: commit:** `feat(comunidad): reseñas, nota y creadores ocultos`.

### Task 3: API `planes`: insignia, retirada, nota, búsqueda y enlace al autor

**Files:**
- Modify: `packages/contracts/src/planes.ts` (+ test).
- Modify en `apps/api/src/modules/planes/`:
  - `domain/plan.ts`, `review.ts` y `draft.ts`;
  - `application/{review-use-cases,draft-use-cases,public-use-cases,ports}.ts` y `badge-evidence.ts` (nuevo, + test);
  - `infrastructure/{schema,drizzle-plan-repository,in-memory-plan-repository,postgres-search-index,in-memory-search-index}.ts`;
  - `http/*`;
  - `index.ts`.
- Modify: `apps/api/src/modules/medios/` (`placedBy` en `photos`, en el contrato de subida y en el puerto que lee las fotos del viaje para `planes`), `packages/contracts/src/medios.ts`.
- Modify: `apps/api/src/app.ts`, `app.int.test.ts`, la migración y el cliente.

**Interfaces:**
- **Contratos:**
  - `PlanStatusSchema` gana `"removed"`. `MyPlan` lleva `removal: { reason: string; at: string } | null`.
  - `PublicPlanSchema` y el esquema de la tarjeta que ya usan Descubrir y Buscar ganan:
    - `verified: boolean`;
    - `rating: { average: number | null; count: number }`;
    - `author.profileLink: ProfileLink | null` (`ProfileLink` se importa de `comunidad.ts`; `null` en los planes de la app).
  - `DraftSchema` y la entrada del borrador ganan `badgeRequested: boolean`.
  - La vista de revisión (`getForReview`) gana `badge: { requested: boolean; current: boolean; evidence: BadgeEvidence | null }`:
    ```
    BadgeEvidence = {
      stops: { stopId, name, tripPhotos, datedInTrip, placedByGps }[];
      days:  { dayNumber, plannedMinutes, availableMinutes }[];
      summary: { stopsWithEvidence, totalStops };
    }
    ```
  - `approvePlanRoute` acepta `{ badge?: { grant: boolean; reason: string | null } }`. Si la versión pidió la insignia, `badge` es obligatorio.
  - `listPlansRoute` acepta `order=relevance|best_rated`, `verified=true` y `minRating=4.5`.
  - Medios: `PhotoUploadSchema` acepta `placedBy: "gps" | "time" | "manual"` opcional; `PhotoSchema` no lo devuelve.
- **Tablas:**
  - `plans` gana:
    - `verified bool default false`, `verified_by`, `verified_at`;
    - `rating_avg numeric(3,2) null` y `rating_count int default 0`;
    - `removed_at`, `removed_reason`;
  - `plan_versions` gana `badge_requested bool default false`;
  - `plan_reviews` gana `badge_decision ('granted' | 'denied' | null)` y `badge_reason`;
  - la tabla nueva `planes.blocked_media (plan_id, source_media_id)`;
  - `medios.photos` gana `placed_by text null`.
- **Funciones que expone `planes/index.ts`** (las usan las tareas 5 y 7 por `ModerationTargets` y la limpieza de cuentas):
  - `removePlan(deps, planId, reason): Promise<{ authorProfileId: string | null; title: string } | null>`;
  - `removePlanMedia(deps, planId, mediaId, reason)`, que bloquea su `sourceMediaId`;
  - `removeMediaBySource(deps, sourceMediaIds: string[]): Promise<{ planId; authorProfileId; title; removed: number }[]>`;
  - `revokeBadge(deps, planId)`;
  - `planFacts(deps, planId)`, para el puerto `PlanFacts` de la tarea 2;
  - `plansUsedInTrip`, para `ReviewEligibility`.
- **Eventos:** `planes.BadgeGranted { planId, planTitle, authorProfileId }` y `planes.BadgeDenied { …, reason }`.
- **Escucha** `comunidad.PlanRatingChanged`: actualiza `rating_avg` y `rating_count` y reindexa.
- **Puerto nuevo** `HiddenCreators.of(profileId): Promise<string[]>`, que `app.ts` cablea a `hiddenCreatorsOf` de la tarea 2. La búsqueda y Descubrir excluyen esos autores cuando hay sesión.
- **`badgeEvidence(version, tripPhotos, trip): BadgeEvidence`** (función pura):
  - `datedInTrip` cuenta las fotos con `takenAt` entre `startDate` y `endDate` y con `dayNumber` igual al de la parada;
  - `placedByGps` cuenta las de `placedBy === "gps"`;
  - una parada tiene pruebas si `datedInTrip >= 1` y `placedByGps >= 1`;
  - `plannedMinutes` es la suma de `durationMinutes` y de los traslados del día;
  - `availableMinutes` es 960 (de 08:00 a 24:00), salvo que el plan fije horas.

- [ ] **Step 1: tests que fallan:**
  - **`badgeEvidence`:** 3 paradas, 2 con foto datada y por GPS, da `summary { 2, 3 }`; una foto con `placedBy: null` no cuenta como GPS.
  - **Aprobar:**
    - aprobar con la insignia concedida pone `verified` y publica `BadgeGranted`;
    - aprobar sin `badge` cuando se pidió da 400;
    - negarla publica igual y manda `BadgeDenied` con su motivo;
    - una versión nueva aprobada sin tocar la insignia la conserva;
    - aprobar con `{ grant: false }` en un plan ya verificado la quita.
  - **Retirar:**
    - `removePlan` pone `removed`, lo saca del índice y `hidePlan`/`showPlan` responden 409;
    - quien lo guardó lo sigue leyendo con el aviso;
    - una versión nueva aprobada de un plan `removed` lo deja `published`.
  - **Quitar fotos:**
    - `removePlanMedia` lo quita de la versión publicada y de la versión en curso, y un envío posterior con ese `sourceMediaId` en `selection` da 422;
    - `removeMediaBySource` devuelve los planes tocados con su número de fotos.
  - **Búsqueda:**
    - con 4 planes (5,0 con 1 reseña, 4,8 con 40, 4,6 con 3 y 0 reseñas con 90 usos), `order=best_rated` da `[4,8, 4,6, 0 reseñas, 5,0]`;
    - con `minRating=4.5` no sale el de 0 reseñas;
    - con `verified=true` solo salen los verificados;
    - un autor oculto no sale para quien lo ocultó y sí para otra persona.
  - **Autor y fotos:**
    - el autor público lleva `profileLink.username` solo con «Perfil público» encendido; si no, `username: null` y `profileId`;
    - subir una foto con `placedBy: "gps"` lo guarda, y la respuesta no lleva coordenadas.
  - **Integración:** enviar con la insignia pedida, la revisora ve `evidence` y concede; la tarjeta lleva `verified: true`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. `ProfileLinks` (de la tarea 2) da el enlace del autor. `HiddenCreators` se pide antes de la consulta de búsqueda.
- [ ] **Step 4:** `pnpm contracts:generate`; en verde, incluido `test:int`.
- [ ] **Step 5: commit:** `feat(planes): insignia, retirada, nota y Mejor valorados`.

### Task 4: API `perfil` y `guardados`: página del creador y listas públicas

**Files:**
- Modify: `packages/contracts/src/perfil.ts` y `guardados.ts` (+ tests).
- Create: `apps/api/src/modules/perfil/application/creator-page.ts` (+ test).
- Modify: `apps/api/src/modules/perfil/{application/profile-use-cases.ts,http/routes.ts,index.ts}`.
- Modify: `apps/api/src/modules/guardados/{domain/saved.ts,application/{use-cases,ports}.ts,infrastructure/*,http/routes.ts,index.ts}`.
- Modify: `apps/api/src/app.ts`, `app.int.test.ts`, la migración y el cliente.

**Interfaces:**
- **Contratos:**
  - `CreatorPageSchema`:
    ```
    { profileId, name, initial,
      username: string | null, city: string | null, bio: string | null,
      counters: { plans, travelers },
      rating: { average: number | null; count: number },
      verifiedTrips: number | null,
      places: { countries: number; cities: number },
      plans: PlanCard[],
      lists: PublicListSummary[],
      hiddenByMe: boolean }
    ```
    `verifiedTrips` es el número de planes con la insignia; `null` si no tiene ninguno.
  - Rutas:
    - `GET /v1/perfil/{username}` → `CreatorPage`; responde solo con «Perfil público» encendido;
    - `GET /v1/creadores/{profileId}` → `CreatorPage`; responde si tiene planes publicados y visibles, o «Perfil público»; si no, 404;
    - las dos con sesión opcional (`hiddenByMe`).
  - Listas:
    - `ListVisibilitySchema` gana `"public"`;
    - `GET /v1/listas/{listId}` (sin sesión) → `PublicListSchema { id, name, cover: PlanMediaRef | null, owner: { name, profileLink }, items: (PlanCard | PublicPlace)[] }`;
    - `PublicPlace` es la copia de `saved_places`: nombre, tipo, barrio, coordenadas y plan de origen.
  - `PublicProfileSchema` actual se sustituye por `CreatorPageSchema`. La app no usaba esa ruta.
- **Puertos de `perfil`:**
  - `CreatorStats.of(profileId): Promise<{ plans: PlanCard[]; counters; places; verifiedTrips }>`, sobre `planes`;
  - `CreatorRating.of(profileId)`, sobre `comunidad`: media y número de todas las reseñas `visible` de sus planes;
  - `PublicLists.of(profileId)`, sobre `guardados`.
- **`guardados`:**
  - crear o editar con `public` exige «Perfil público» encendido; si no, 409 `PROFILE_NOT_PUBLIC` (código nuevo), y la app enciende el perfil antes;
  - escucha `perfil.PublicProfileTurnedOff` (evento nuevo de `perfil`) y pasa a `private` sus listas `public`;
  - un plan no publicado o retirado no sale en la lista pública;
  - la portada es la foto de vista previa del primer plan con foto.

- [ ] **Step 1: tests que fallan:**
  - **Página del creador:**
    - sin «Perfil público» y con 1 plan publicado: `/v1/creadores/{id}` responde con `username`, `city` y `bio` a `null` y `lists: []`, y `/v1/perfil/{username}` da 404;
    - al encenderlo, salen esos campos y la lista pública;
    - sin planes y sin perfil público, los dos dan 404;
    - con 2 planes en Lisboa (Portugal) y Oporto (Portugal), `places` da `{ countries: 1, cities: 2 }`;
    - `counters.travelers` es la suma de `uses`.
  - **Listas:**
    - una lista `public` con un plan publicado y uno retirado solo enseña el publicado, sin sesión;
    - pasar a `public` sin perfil público da 409;
    - apagar el perfil público deja la lista en `private` y `/v1/listas/{id}` da 404.
  - **Integración:** la página del creador refleja la nota tras una reseña.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `pnpm contracts:generate`; en verde, incluido `test:int`.
- [ ] **Step 5: commit:** `feat(perfil,guardados): página del creador y listas públicas`.

### Task 5: API `comunidad`: denuncias, moderación y avisos de cambio

**Files:**
- Modify: `packages/contracts/src/comunidad.ts` (+ test).
- Create en `apps/api/src/modules/comunidad/`:
  - `domain/report.ts` (+ test);
  - `application/report-use-cases.ts`, `moderation-use-cases.ts` y `stop-notice-use-cases.ts` (+ tests);
  - el repositorio de denuncias (contrato, en memoria y Drizzle).
- Modify: `comunidad/http/routes.ts`, `index.ts`; `apps/api/src/app.ts`, `app.int.test.ts`, la migración y el cliente.

**Interfaces:**
- **Contratos:**
  - `REPORT_TARGETS = ["plan", "plan_media", "review", "list"] as const`.
  - Motivos por tipo, de spec §2.5.3:
    - `plan`: `false_info`, `not_own_photos`, `offensive`, `spam`, `other`;
    - `plan_media`: `unwanted_person`, `not_own_photo`, `offensive`, `other`;
    - `review`: `not_traveled`, `offensive`, `spam`, `other`;
    - `list`: `offensive`, `spam`, `other`.
  - `createReportRoute`: `POST /v1/denuncias { targetType, targetId, planId?, reason, text? }` → 201, o 200 si ya existía. `planId` es obligatorio con `plan_media`.
  - `moderationQueueRoute`: `GET /v1/revision/denuncias?cursor` → `{ items: { targetKey, targetType, targetId, planId, preview, count, reasons: { reason, count }[], texts: string[], firstAt }[] }`.
    - Las denuncias abiertas se agrupan por cosa, ordenadas por `count` descendente y luego `firstAt`.
    - No lleva perfiles de quien denunció.
    - `targetKey = "<type>:<id>"`.
  - `moderateRoute`: `POST /v1/revision/denuncias/{targetKey}`, con `{ action: "hide" | "dismiss" | "revoke_badge", reason?: RuleId }`. `reason` es obligatorio con `hide`, y `RuleId` sale de las normas del boceto 63, que ya están en `es.json` (`planes.rules.*`).
  - `createStopNoticeRoute`: `POST /v1/planes/{planId}/paradas/{stopId}/aviso`, con `{ kind: "closed" | "hours" | "price" | "other", text? }` → 201. Solo para quien puede reseñar el plan: misma regla, con `canReview`, pero sin exigir que no haya reseñado.
- **Puerto `ModerationTargets`** (lo cablea `app.ts`):
  - `hidePlan`, que llama a `removePlan` de la tarea 3;
  - `hidePlanMedia`, que llama a `removePlanMedia`;
  - `revokeBadge`;
  - `hideList`, que pide a `guardados` una función nueva `hideList(listId)`: pasa a `private` y marca `moderated_at`;
  - `describe(targetType, targetId)`, que devuelve `{ authorProfileId, title }` para el aviso y la vista previa.
- **Reseña ocultada:** pone `status = "hidden"` y publica `PlanRatingChanged`.
- **Eventos:**
  - `comunidad.ContentModerated { authorProfileId, targetType, title, reason }`;
  - `comunidad.ReportResolved { reporterProfileIds: string[] }`, que se publica una vez por cosa, con todos los que denunciaron;
  - `comunidad.StopNoticeCreated { planAuthorProfileId, planTitle, stopName, kind }`.
- **Tablas:** el índice único de `reports` es `(reporter_profile_id, target_type, target_id)`, que evita duplicados aunque lleguen a la vez:
  ```
  reports (id, reporter_profile_id, target_type, target_id, plan_id, reason, text,
           status ('open' | 'actioned' | 'dismissed'), decided_by, action, decision_reason,
           decided_at, created_at)
  stop_notices (id, plan_id, stop_id, profile_id, kind, text, created_at)
  ```

- [ ] **Step 1: tests que fallan:**
  - **Denuncias:**
    - un motivo que no es de su tipo da 400;
    - repetir la misma denuncia da 200 y no suma;
    - dos a la vez dejan una sola fila;
    - sin sesión da 401;
    - la fila 31 del día da 429.
  - **Bandeja:**
    - 2 personas denuncian la misma reseña y la bandeja muestra 1 elemento con `count: 2`;
    - la respuesta no contiene ningún `profileId` de quien denunció (se comprueba en el JSON);
    - quien no es revisora recibe 404.
  - **`hide`:**
    - sobre la reseña la oculta, recalcula la nota, publica `ContentModerated` para su autor y `ReportResolved` con las 2 personas, y cierra las 2 denuncias como `actioned`;
    - sobre un plan llama a `ModerationTargets.hidePlan`;
    - sin `reason` da 400.
  - **`dismiss`:** cierra sin tocar la cosa y sin avisar al autor; sí publica `ReportResolved`.
  - **`revoke_badge`:** sobre algo que no es un plan da 400.
  - **Aviso de cambio:** quien no usó el plan recibe 403; quien lo usó lo crea y se publica `StopNoticeCreated`.
  - **Integración:** denunciar un plan, retirarlo desde la bandeja y comprobar que desaparece de `GET /v1/planes` y que «Mostrar» da 409.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. `ReviewerCheck` se cablea con `planes.reviewers`, la misma comprobación que `requireReviewer`, expuesta en `planes/index.ts` como `isReviewer(deps, profileId)`.
- [ ] **Step 4:** `pnpm contracts:generate`; en verde, incluido `test:int`.
- [ ] **Step 5: commit:** `feat(comunidad): denuncias, moderación y avisos de cambio`.

### Task 6: API `notificaciones`: tipos nuevos y «¿Qué tal fue?»

**Files:**
- Modify: `apps/api/src/modules/notificaciones/{domain/notification.ts,application/subscribers.ts}` (+ tests), `packages/contracts/src/notificaciones.ts`.
- Create: `apps/api/src/modules/comunidad/application/review-prompts.ts` (+ test) y la tabla `comunidad.review_prompts (trip_id, plan_id, profile_id, sent_at)`, con PK compuesta.
- Modify: `apps/api/src/main.ts` (handler `scheduled`), `apps/api/wrangler.jsonc` (`"triggers": { "crons": ["0 * * * *"] }` en staging y producción), `apps/api/src/app.ts` y `main.test.ts`.

**Interfaces:**
- **`NotificationType`** gana:
  - `review_created`;
  - `badge_granted` y `badge_denied`;
  - `content_moderated`;
  - `report_resolved`;
  - `stop_notice`;
  - `review_prompt`;
  - `media_removed_account_deleted`.

  El aviso lleva `planId: string | null`: la columna es nueva y los avisos de planes la rellenan, también `plan_approved` y `plan_rejected` desde ahora.
- `review_created` solo se crea si el creador tiene `preferences.notifications.salesAndReviews` encendido. Lo lee un puerto nuevo sobre `perfil`: `NotificationPreferences.allows(profileId, "salesAndReviews")`.
- **`sendReviewPrompts(deps, now): Promise<number>`:**
  - busca, por un puerto `EndedPlanTrips.since(fromDate)`, los viajes con `plan_uses` cuyo `endDate` (en su `timeZone`) es anterior a hoy en esa zona y posterior o igual a hace 7 días;
  - por cada miembro que puede reseñar y aún no ha reseñado ni recibido el aviso, crea `review_prompt` con el plan y el viaje, e inserta en `review_prompts`.
- **El handler `scheduled`** de `main.ts` monta las dependencias igual que `fetch` y llama a `sendReviewPrompts`. Los errores van a `errorReporter` y no se relanzan.

- [ ] **Step 1: tests que fallan:**
  - cada evento de las tareas 2, 3 y 5 crea su aviso para quien toca, con el texto de spec §2;
  - `review_created` no se crea con `salesAndReviews` apagado;
  - un viaje a Tokio que acaba el 17 manda el aviso con `now` = 18 a las 00:10 de Tokio, y no con `now` = 17 a las 23:50 de Tokio;
  - una segunda ejecución no lo repite;
  - quien ya reseñó no lo recibe;
  - un viaje que acabó hace 8 días no lo recibe;
  - `main.test.ts`: `scheduled` llama a `sendReviewPrompts` y no lanza si falla.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `pnpm contracts:generate`; en verde, incluido `test:int`.
- [ ] **Step 5: commit:** `feat(notificaciones): avisos de comunidad y «¿Qué tal fue?»`.

### Task 7: API: cuenta borrada, descarga de datos y fotos en planes de otros

**Files:**
- Create: `apps/api/src/modules/comunidad/application/account.ts` (+ test).
- Modify: `apps/api/src/modules/planes/application/cleanup.ts` (+ test), `apps/api/src/modules/medios/` (lo que sepa listar los ids de foto y vídeo de un perfil antes de borrarlos), `apps/api/src/app.ts`, `app.int.test.ts`.

**Interfaces:**
- **`comunidad`** escucha `identidad.AccountDeleted`:
  - borra sus reseñas (y sus fotos por `ReviewMediaStore.deleteForReview`), y publica `PlanRatingChanged` por cada plan tocado;
  - borra sus denuncias, sus ocultaciones, las que le apuntan y sus `stop_notices`;
  - registra en `dataExport` la sección `comunidad`: reseñas, denuncias (motivo, cosa y fecha) y creadores ocultos.
- **Fotos en planes de otros:**
  - antes de que `medios` borre las fotos y los vídeos del perfil, `planes` llama a `removeMediaBySource(ids)` (tarea 3) con los ids de lo que subió;
  - por cada plan tocado de otro autor, publica `planes.MediaRemovedAccountDeleted { planId, planTitle, authorProfileId, removed }`, que `notificaciones` convierte en el aviso;
  - el orden se garantiza con un puerto `UploadedMedia.idsOf(profileId)` sobre `medios`, que se consulta en el handler de `planes` antes de su propio borrado. El bus es síncrono y respeta el orden de suscripción: el plan fija ese orden en `app.ts` y lo comprueba con un test.
- **Listas públicas:** se borran con sus listas, como ya hace `guardados`.

- [ ] **Step 1: tests que fallan:**
  - borrar la cuenta con 1 reseña en un plan con 2 reseñas deja la nota con 1;
  - sus denuncias desaparecen de la bandeja;
  - una foto suya copiada en el plan publicado de otra persona del grupo desaparece de la versión publicada y de R2 (`InMemoryFileStorage` vacío para esas claves);
  - el plan sigue `published`, y su autor recibe `media_removed_account_deleted` con `count: 1`;
  - la descarga de datos de una cuenta incluye `comunidad`;
  - **Integración:** el mismo recorrido con Drizzle.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde, incluido `test:int`.
- [ ] **Step 5: commit:** `feat(comunidad): cuenta borrada y descarga de datos`.

### Task 8: App: maqueta, feature `comunidad` y pregunta de personas en `medios`

**Files:**
- Create: `apps/mobile/src/maqueta/comunidad.ts`.
- Modify: `apps/mobile/src/maqueta/{server,fixtures,planes,guardados,types}.ts` y `server.test.ts`.
- Create: `apps/mobile/src/features/comunidad/{api,hooks,index,testing}.ts(x)` y `ComunidadCacheReset.tsx` (+ test).
- Move: `apps/mobile/src/features/planes/publish/{PeopleSheet,BlurScreen}.tsx` (+ tests) a `apps/mobile/src/features/medios/people/`, con `index.ts`, sin cambiar lo que ve el usuario.
- Modify: `apps/mobile/src/features/planes/publish/*`, que pasan a importar de `medios`, y `apps/mobile/src/features/medios/index.ts`.
- Create: `apps/mobile/src/features/comunidad/{Stars,RatingSummary,VerifiedTag}.tsx` (+ tests).

**Interfaces:**
- **Hooks** (`comunidad/hooks.ts`):
  - `useReviews(planId, filter)`;
  - `useCreateReview(planId)`, `useUpdateReview()` y `useDeleteReview()`, que invalidan las reseñas, la ficha y la tarjeta;
  - `useHiddenCreators()` y `useToggleHiddenCreator()`;
  - `useCreatorPage({ profileId } | { username })`;
  - `useReport()`;
  - `useStopNotice()`;
  - `useModerationQueue()` y `useModerate()`;
  - `usePublicList(listId)`.
- **`PeopleSheet` y `BlurScreen`:**
  - reciben `onAnswer(mode)` y `onBlurred(file)` en lugar de tocar el borrador;
  - el borrador de planes les pasa sus callbacks;
  - la ruta de difuminar de la reseña es `apps/mobile/app/planes/[planId]/valorar-difuminar.tsx`.
- **Piezas visuales:**
  - `Stars({ value, onChange?, size })`: con `onChange` es editable, con un botón por estrella;
  - `RatingSummary({ summary })`: media, número y barras de 5 a 1;
  - `VerifiedTag({ onPress })`: la etiqueta «Plan probado».
- **La maqueta** responde a todas las rutas nuevas de las tareas 2 a 6, con 3 reseñas del plan de Lisboa, un creador con perfil público y otro sin él, y una bandeja con 2 elementos.

- [ ] **Step 1: tests que fallan:**
  - la maqueta responde a cada ruta nueva con la forma de su contrato (`server.test.ts`, validando con los esquemas de `@app/contracts`);
  - `Stars` editable cambia el valor y anuncia el texto de cada estrella;
  - `RatingSummary` sin reseñas no pinta nada;
  - los tests de `PeopleSheet` y `BlurScreen` siguen pasando en su sitio nuevo;
  - `ComunidadCacheReset` limpia las claves al cambiar de cuenta.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde, incluido `check:maqueta`.
- [ ] **Step 5: commit:** `feat(app): maqueta y piezas de comunidad`.

### Task 9: App: reseñas y valorar (bocetos 37 y 33)

**Files:**
- Create: `apps/mobile/src/features/comunidad/{ReviewsScreen,RateScreen,ReviewCard}.tsx` (+ tests).
- Create: `apps/mobile/app/planes/[planId]/resenas.tsx`, `valorar.tsx` y `valorar-difuminar.tsx`.
- Modify: `apps/mobile/src/features/planes/PlanScreen.tsx` (hueco de `:43`, + test), `PlanViewerScreen.tsx` (también abre fotos de reseña) y `apps/mobile/comparar.json`.

**Interfaces:**
- **La ficha** (`PlanScreen`):
  - bajo el título va `RatingSummary` compacto («4,9 · 94 reseñas»), que abre Reseñas;
  - más abajo, el bloque «Reseñas» con las 2 más recientes, «Ver las N reseñas» y «Escribir reseña» si `permission.allowed`;
  - con `permission.reason === "not_traveled"` o `"not_started"`, sale el texto «Solo pueden reseñar quienes viajaron con este plan»;
  - con `myReviewId`, el botón es «Editar tu reseña».
- **Reseñas** (boceto 37):
  - resumen con las barras;
  - `SegmentedTabs` con «Todas» y «Con fotos»;
  - lista paginada de `ReviewCard`;
  - botón fijo «Escribir reseña» con la misma regla que la ficha;
  - menú de cada reseña ajena: «Denunciar reseña» y «Dejar de ver a <nombre>»; en la propia: «Editar» y «Borrar», con confirmación.
- **Valorar** (boceto 33):
  - cabecera con el plan, el autor y «viaje del <inicio> al <fin>» del `permission.trip`;
  - las estrellas con su texto;
  - las etiquetas como fichas seleccionables;
  - «Tu opinión», con 1000 caracteres;
  - «Añadir fotos», que elige del álbum del viaje (la pantalla de elegir fotos de la 6c) o de la galería;
  - cada foto nueva pasa por `PeopleSheet` y, si hace falta, por `BlurScreen` antes de entrar;
  - «Publicar reseña» apagado sin estrellas, con el motivo bajo el botón de la 6c;
  - al publicar vuelve a la ficha con un `Toast`.
- **Fotos de la galería:** pasan por el recorrido sin metadatos de la fase 5 antes de `uploadReviewPhotoRoute`.

- [ ] **Step 1: tests que fallan:**
  - la ficha con `permission.allowed` muestra «Escribir reseña», y con `not_started` muestra el texto literal y no el botón;
  - Reseñas con «Con fotos» pide `filter=photos`;
  - Valorar sin estrellas tiene el botón apagado con su motivo;
  - una foto sin responder la pregunta de personas no se sube ni cuenta en las 6;
  - publicar manda `tripId`, estrellas, etiquetas, texto y `media` en orden;
  - salir con cambios pide confirmación;
  - borrar la propia pide confirmación y vuelve a pedir la lista.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `pnpm --filter @app/mobile comparar Resenas` y `comparar Valorar`; en verde.
- [ ] **Step 5: commit:** `feat(app): reseñas y valorar`.

### Task 10: App: nota, «Plan probado» y «Mejor valorados» (bocetos 5, 34, 36, 138 y 105)

**Files:**
- Create: `apps/mobile/src/features/comunidad/VerifiedScreen.tsx` (+ test) y `apps/mobile/app/plan-probado.tsx`.
- Modify en `apps/mobile/src/features/planes/`:
  - `PlanCard.tsx`;
  - `DiscoverScreen.tsx` (hueco de `:42`), `SearchScreen.tsx` (`:41`), `FiltersScreen.tsx` (`:24`), `searchFilters.ts` y `searchParams.ts`;
  - `publish/DetailsScreen.tsx` (`:60`) y `publish/ReviewScreen.tsx` (`:37`);
  - `review/ReviewPlanScreen.tsx` (+ tests).

  También `apps/mobile/comparar.json`.

**Interfaces:**
- **`PlanCard`:**
  - pinta la nota («4,9») si `rating.count >= 1`;
  - pinta `VerifiedTag` si `verified`, que abre `plan-probado`;
  - el autor es pulsable si tiene `profileLink`.
- **La ficha** (`PlanScreen`) también pinta `VerifiedTag` junto al autor si `verified`, como en el boceto 6.
- **Descubrir y Buscar:**
  - el orden «Mejor valorados» (`order=best_rated`), junto al de siempre;
  - Filtros gana el bloque «Confianza», con «Solo Plan probado» y «Valoración de 4,5 o más»;
  - «Encaja con mis fechas» no se pinta.
- **Publicar, paso 2:**
  - la casilla «Solicitar la insignia "Plan probado"», con el enlace «Qué significa»;
  - se guarda en `badgeRequested` con el autoguardado de la 6c;
  - el paso 4 lo recuerda en el resumen.
- **Revisión:** si `badge.requested`:
  - la sección «Plan probado», con el resumen («8 de 10 paradas con fotos del viaje con fecha y lugar»), la tabla por parada y la tabla por día;
  - «Conceder» y «No conceder», con un motivo obligatorio al negarla;
  - aprobar sin decidir la insignia queda apagado con su motivo.
- **Qué significa «Plan probado»** (boceto 34): los tres puntos y «Lo que no garantiza». El punto 3 dice «avisamos al creador».

- [ ] **Step 1: tests que fallan:**
  - la tarjeta con `rating.count: 0` no pinta la nota;
  - con `verified` pinta la etiqueta y navega a `plan-probado`;
  - Filtros con «Solo Plan probado» manda `verified=true` y con la nota manda `minRating=4.5`;
  - «Mejor valorados» manda `order=best_rated`;
  - el paso 2 guarda `badgeRequested`;
  - la revisión con la insignia pedida no deja aprobar sin decidirla y manda `badge.grant` y `badge.reason`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `comparar PlanProbado`, `comparar Filtros` y `comparar Buscar`; en verde.
- [ ] **Step 5: commit:** `feat(app): nota, Plan probado y Mejor valorados`.

### Task 11: App: perfil del creador, creadores ocultos y listas públicas (bocetos 29, 122 y 140)

**Files:**
- Create: `apps/mobile/src/features/comunidad/{CreatorScreen,HiddenCreatorsScreen}.tsx` (+ tests).
- Create: `apps/mobile/app/creadores/[profileId].tsx`, `perfil/[username].tsx`, `listas/[listId].tsx` y `ajustes/creadores-ocultos.tsx`.
- Modify: `apps/mobile/src/features/guardados/**` (Nueva lista y edición de lista, y la pantalla de lista pública), `apps/mobile/src/features/perfil/PrivacyScreen.tsx` (fila «Creadores ocultos»), `PlanScreen.tsx` (autor pulsable) y `comparar.json`.

**Interfaces:**
- **Perfil del creador** (boceto 29):
  - la inicial, el nombre, y `@usuario` y la ciudad si vienen;
  - la bio si viene;
  - los números «planes», «viajeros» y «valoración» (la valoración solo con alguna reseña);
  - la línea «Plan probado · Ubicaciones verificadas con las fotos de sus N viajes», si `verifiedTrips`;
  - «Dónde ha estado: N países · M ciudades»;
  - «Planes de <nombre>» y sus listas públicas;
  - el menú con «Dejar de ver sus planes» o «Volver a ver sus planes»;
  - sin «Seguir».
- **Las rutas:** `creadores/[profileId]` y `perfil/[username]` usan la misma pantalla. El enlace del autor elige `perfil/<username>` si hay `username` y, si no, `creadores/<profileId>`.
- **Nueva lista:**
  - «Quién la ve» gana «Pública en mi perfil · Cualquiera puede verla»;
  - si el perfil no es público, un diálogo dice «Tu perfil pasará a ser público»; con «Sí», enciende el perfil (`PATCH /v1/perfil/yo`) y crea la lista;
  - con «No», se queda en «Solo yo».
- **Lista pública** (`listas/[listId]`): el nombre, la portada, la dueña (pulsable) y los elementos, sin cuenta. A la dueña le sale «Editar».
- **Creadores ocultos:** la lista con «Volver a ver», en Ajustes › Privacidad.

- [ ] **Step 1: tests que fallan:**
  - un perfil sin `username` no pinta `@` ni la ciudad;
  - con `rating.count: 0` no pinta la valoración;
  - no hay ningún botón «Seguir»;
  - el autor de la ficha navega a `perfil/<username>` o a `creadores/<id>` según venga;
  - Nueva lista pública con el perfil privado muestra el diálogo literal, y «Sí» llama primero a encender el perfil;
  - la lista pública se abre sin sesión;
  - «Dejar de ver sus planes» y «Volver a ver» llaman a sus rutas e invalidan Descubrir.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `comparar PerfilPublico` y `comparar NuevaLista`; en verde.
- [ ] **Step 5: commit:** `feat(app): perfil del creador y listas públicas`.

### Task 12: App: denunciar, avisar de un cambio y bandeja de moderación (bocetos 61 y 62)

**Files:**
- Create en `apps/mobile/src/features/comunidad/`:
  - `ReportScreen.tsx`, `ReportSentScreen.tsx` y `StopNoticeSheet.tsx`;
  - `moderation/ModerationQueueScreen.tsx` y `moderation/ModerationItemScreen.tsx` (+ tests).
- Create: `apps/mobile/app/planes/[planId]/denunciar.tsx` (con `?target=plan|plan_media|review|list&id=`), `denuncia-enviada.tsx`, `apps/mobile/app/revision/denuncias/index.tsx` y `[targetKey].tsx`.
- Modify: `PlanScreen.tsx` («Denunciar este plan»), `PlanViewerScreen.tsx` (`:13`, «Denunciar foto»), `StopCardScreen.tsx` (`:47`, «Avisar de un cambio»), la lista pública (menú «Denunciar lista»), la entrada de Perfil para revisoras (junto a «Revisar planes»), la pantalla de Avisos (los tipos nuevos de la tarea 6 con su destino) y `comparar.json`.

**Interfaces:**
- **Denunciar** (boceto 61):
  - el título según la cosa: «Denunciar este plan», «Denunciar foto», «Denunciar reseña» o «Denunciar lista»;
  - la línea con la cosa y su autor;
  - los motivos de su tipo, como opciones de radio;
  - «Cuéntanos más (opcional)», con 500 caracteres;
  - el texto literal del spec;
  - «Enviar denuncia», apagado sin motivo.
- **Denuncia enviada** (boceto 62):
  - el texto del boceto;
  - «Dejar de ver planes de <nombre>» (o «las reseñas de <nombre>» si era una reseña);
  - «Volver», que vuelve a la cosa, e «Ir al inicio».
- **Avisar de un cambio:** una hoja con «Ha cerrado», «Ha cambiado el horario», «Ha cambiado el precio» y «Otro», y texto opcional. Solo sale si la ficha dice que puedo reseñar (`permission.trip !== null`, también si ya reseñé).
- **Bandeja:**
  - la lista de la cola, con la vista previa, el número de denuncias y los motivos;
  - el detalle, con los textos, «Ver en su sitio» y las acciones «Ocultar» (pide la norma), «Descartar» y, en planes verificados, «Quitar la insignia»;
  - con las piezas de «Revisar planes».
- **Avisos:** cada tipo nuevo abre su destino:
  - `review_prompt` abre Valorar;
  - `review_created` abre Reseñas;
  - `content_moderated` abre las normas;
  - `badge_*` abre Mis planes;
  - `stop_notice` abre la parada del plan;
  - `report_resolved` no abre nada.

- [ ] **Step 1: tests que fallan:**
  - Denunciar con `target=review` lista solo los 4 motivos de reseña, y sin motivo el botón está apagado;
  - enviar navega a Denuncia enviada, y «Dejar de ver» llama a ocultar al autor;
  - sin sesión, «Denunciar» lleva a `necesitas-cuenta`;
  - «Avisar de un cambio» no sale sin `permission.trip`;
  - la bandeja solo es accesible para revisoras (la entrada no sale a las demás);
  - «Ocultar» sin norma está apagado;
  - el aviso `review_prompt` abre `planes/<id>/valorar`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** `comparar Denunciar` y `comparar DenunciaEnviada`; en verde.
- [ ] **Step 5: commit:** `feat(app): denuncias, avisos de cambio y moderación`.

### Task 13: App: `placedBy` al subir y estado «Retirado» en Mis planes

**Files:**
- Modify: `apps/mobile/src/features/medios/{placePhoto,stopMedia}.ts` y la cola de subidas de la 6c (`queue/*`) (+ tests).
- Modify: `apps/mobile/src/features/planes/mine/{MyPlansScreen,PlanStatusScreen,VisibilityAction,state}.tsx` (+ tests).

**Interfaces:**
- **`placePhoto`** devuelve `{ dayNumber, stopId, placedBy }`:
  - `gps` si la parada salió por coordenadas;
  - `time` si solo se fijó el día por la hora;
  - si no, `manual`.

  Si la persona cambia la parada propuesta, pasa a `manual`. Al añadir desde la parada (6c), es `manual`. La cola guarda `placedBy` con cada entrada y lo manda al subir.
- **Mis planes:**
  - un plan `removed` sale como «Retirado», con el motivo y el enlace a las normas;
  - sin «Mostrar»;
  - con «Enviar una versión nueva».

- [ ] **Step 1: tests que fallan:**
  - una foto con coordenadas cerca de una parada sube con `placedBy: "gps"`; cambiarle la parada la deja en `manual`; una sin coordenadas con hora va con `time`;
  - una entrada de la cola guardada antes de esta tarea (sin `placedBy`) sube sin el campo;
  - el plan `removed` no tiene «Mostrar» y sí «Enviar una versión nueva».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(app): placedBy al subir y planes retirados`.

### Task 14: Cierre

**Files:**
- Modify: `docs/fases/fase-6b-checklist.md`, `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7 y §9, según el §9 del spec de la 6b) y `apps/mobile/comparar.json`.

- [ ] **Step 1:**
  - repasa los 18 criterios de spec §7 y marca en la checklist cuáles prueba un test (con su archivo) y cuáles quedan para el móvil;
  - lleva a «Pruebas en el móvil» el recorrido del criterio 2 (reseñar con foto difuminada) y del criterio 10 (denunciar y moderar).
- [ ] **Step 2:** aplica el cambio al spec de arquitectura: fila 6b de §9 con este diseño, la fila 9 con la copia fija de lo comprado, y en §7 lo que añade `comunidad`.
- [ ] **Step 3:** `pnpm --filter @app/mobile comparar` de todos los bocetos de la fase; las diferencias que queden van a «Pendiente».
- [ ] **Step 4:** en verde todo: `pnpm test`, `typecheck`, `lint`, `boundaries`, `format:check`, `check:maqueta` y `test:int` en Docker.
- [ ] **Step 5: commit:** `docs(fase-6b): checklist y spec de arquitectura`.
