# Fase 6c · Menos fricción: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que añadir fotos a un viaje, corregirlas, publicar un plan y usar el plan de otro sean fáciles y no den sustos:
- una foto se añade desde la parada en 3 toques;
- nada se pierde por volver atrás o quedarse sin red;
- ninguna foto con personas se publica sin preguntar;
- el caso del estudio se publica en 20 toques o menos.

**Arquitectura:**
1. Una tarea de deuda de la 6a.
2. La API, solo con cambios aditivos:
   - `medios` gana la lista de vídeos del viaje, mover vídeos y la marca `private` en fotos y vídeos;
   - `planes` y `viajes` ganan la nota «Cómo llegar a la siguiente» (`travel_note`), que usar un plan copia al viaje.
3. La app:
   - piezas comunes nuevas: aviso breve (`Toast`), diálogo de descartar, motivo bajo el botón apagado y pestañas con texto;
   - una cola persistente de subidas por cuenta, sobre el modelo de `gastos/offline`;
   - la colección única de fotos y vídeos del viaje, con sus pantallas: álbum, rejilla del día, visor con acciones, hoja «Añadir», elegir fotos, parada con carrusel y Plan del viaje con cabecera de foto;
   - el diario, con recuerdos que se editan y se borran;
   - publicar rehecho: autoguardado, una pantalla por parada, pregunta de personas, «Te falta» y vista previa real;
   - la corrección de un plan rechazado en una pantalla;
   - la ficha del plan y «Usar este plan» empezando por la fecha;
   - la coherencia de colores y textos.
4. Las pruebas de Maestro, la cuenta de toques y el cierre conjunto con la 6a.

**Tecnología:**
- API: Hono y `@hono/zod-openapi` en Cloudflare Workers, Drizzle y Neon Postgres, R2.
- App: Expo SDK 58, Expo Router, TanStack Query, `expo-image-picker`, `expo-file-system`, `expo-video`, `@shopify/react-native-skia`, `react-native-gesture-handler` 3.3 y `react-native-reanimated` 4.7 (ya instalados). Nuevo: `expo-media-library`.

**Spec:** `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`. Los hallazgos con archivo y línea están en `docs/ux/2026-12-29-estudio-friccion-viaje.md` y `docs/ux/2026-12-29-estudio-friccion-planes.md`. Deriva de `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md`.

## Restricciones globales

**Alcance** (spec §2, §3)
- Entran los 8 bloques del §2 del spec. Fuera de esta fase:
  - los hallazgos medios y bajos que no caen en una pantalla rehecha;
  - detectar caras;
  - subir con la app cerrada;
  - las rutas de transporte público dentro de la app, que son de la fase 7.
- Una pantalla que se rehace se rehace entera: entran también sus hallazgos medios.

**Privacidad de la 6a, intacta** (spec §4)
- Solo se publica lo que el autor elige; nada sale marcado por defecto.
- Una foto con personas se publica solo difuminada o con permiso.
- La copia difuminada es un JPEG nuevo sin metadatos.
- El servidor sigue rechazando `PLAN_ORIGINAL_BLURRED` (422).
- `PEOPLE_MODES` no cambia (`none`, `blurred`, `permission`).
- **Pregunta de personas estricta (spec §5.3):** una foto recién marcada en la pantalla de la parada no entra en `selection` del borrador ni se autoguarda hasta tener respuesta. Mientras, vive solo en el estado local de la pantalla.
- Un recuerdo `private` y sus medios siguen sin existir para los demás: 404, y fuera de toda lista.

**API**
- Los cambios son aditivos y llevan contrato en `@app/contracts`. Después de registrar rutas: `pnpm contracts:generate`.
- Migraciones solo hacia delante, con `pnpm --filter @app/api db:generate`. Las columnas nuevas admiten nulo.
- Los módulos hablan por puertos cableados en `app.ts`, nunca leen tablas ajenas.
- Cada flujo nuevo de la API tiene su caso en `apps/api/src/app.int.test.ts`.
- `createDb` va con `max: 1`: se autoriza y se piden los datos de otros módulos antes de `withTransaction`.
- Tests de integración solo contra un Postgres desechable de Docker:
  1. `docker run -d --rm --name tt-pg-<tarea> -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app -p 554<nn>:5432 postgres:18`
  2. `db:migrate` y después `test:int`, con `DATABASE_URL=postgres://app:app@localhost:554<nn>/app`.
  3. Parar el contenedor al acabar.

  Nunca contra el `.env.local` de la raíz, que es Neon staging. No se leen ni se imprimen `.env*` ni `.dev.vars`.

**App**
- **Bocetos:** cada pantalla nueva o rehecha es fiel a su boceto de `disenos/`, con piezas de `@app/ui`. El aspecto se sigue; los datos son de ejemplo.
  - Bocetos aprobados: `TimelineFoto`, `HojaAnadir`, `ParadaFotos`, `ParadaFotosB`, `FotosViaje`, `FotosDia`, `VisorAcciones`, `VisorAccionesB`, `ColaSubidas`, `ElegirFotos2`, `RecuerdoMenu`, `RecuerdoMenuB`, `Descartar`, `PublicarParada`, `PreguntaPersonas`, `PreguntaPersonasB`, `PublicarFalta`, `Publicar4Previa`, `CorregirUnico`, `PlanUsar`, `UsarPlan`.
  - Cada uno se añade a `apps/mobile/comparar.json` y se comprueba con `pnpm --filter @app/mobile comparar <id>`.
  - Salen de `comparar.json`: `EditarMediaParada`, `ElegirFotosPublicar`, `Publicar4` y `AdaptarPlanGratis`.
- **Decisiones del usuario sobre los bocetos (spec §3):**
  - El Plan del viaje lleva cabecera de foto (`TimelineFoto`).
  - Las pestañas del viaje llevan texto, y se quitan las fichas «Plan / Hoy».
  - En la parada, «Mover a otro día» es una fila con selector y aviso «Deshacer».
  - «Usar este plan» empieza por la fecha.
- **Ajustes ya acordados a los bocetos:**
  - `PublicarParada` añade un botón visible «Ver en grande» además de la pulsación larga.
  - `PublicarFalta` conserva la barra de consejos, la fila de fotos de cada parada y el asa para ordenar, aunque el boceto no las dibuje.
- **Textos:**
  - Van en `apps/mobile/src/locales/es.json`, dentro de su espacio de nombres (`viajes`, `medios`, `planes`, `onboarding`…). En `en.json` solo si ese espacio ya existe allí.
  - Mayúscula solo al principio. Los textos que fija el spec van literales.
- **Accesibilidad:**
  - zonas táctiles de 44 px o más;
  - cada icono de acción con `accessibilityLabel`;
  - cada gesto (pellizco, doble toque, pulsación larga, arrastrar) tiene un botón equivalente;
  - `minHeight`, nunca altura fija con texto.
- **Navegación:**
  - Para volver: `useGoBack(fallback)` o `router.dismissTo`, nunca `router.back()` a secas.
  - El diálogo de descartar se engancha a toda forma de salir con `useConfirmDiscard`, de la tarea 3.
- **Fronteras:**
  - Una feature solo importa de otra su `index.ts`.
  - `viajes` no importa `medios`, `planes` ni `guardados`: lo que el Plan del viaje necesite de ellas le llega como prop desde la ruta de `app/`.
- **Datos:** las query keys van por cuenta, con su `*CacheReset`.
- **Paquetes:** se instalan con `pnpm --filter @app/mobile exec expo install <paquete>` y solo si funcionan en Expo Go.
- **Maqueta:** gana vídeos en la lista, mover vídeos, `private` y `travelNote`, y `check:maqueta` queda en verde.

**Tareas**
- TDD.
- Al terminar cada tarea, en verde: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` y `pnpm format:check`.
- Lo que no quepa se apunta en `docs/fases/fase-6c-checklist.md`, sección «Pendiente».

**Git**
- La rama `fase-6c` sale de `main` y lleva mergeado el diseño (`fase-6c-diseno`).
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`, con la identidad de la config local y los trailers de la sesión.
- Necesitan el sí del usuario: etiquetar `v*` y ejecutar `revisores.yml` contra producción.

**Paralelo (opcional):** tras la tarea 2 (contratos y API), la línea app arranca con la maqueta. Las tareas 4 (cola) y 3 (piezas comunes) van antes que cualquier pantalla.

## Foco de revisión

1. **Foto marcada y app cerrada antes de responder la pregunta de personas.** Al volver, esa foto no está en `selection` del borrador, ni en el servidor ni en la copia local; las demás siguen. Lo prueba la tarea 13.
2. **Red cortada a mitad de subir 10 fotos.**
   - Al volver la red, o al abrir la app de nuevo, la cola termina sola sin duplicar ninguna, porque el id lo elige el móvil y el servidor responde al reintento con lo guardado.
   - Si una falla del todo, el aviso dice «1 sin subir · Reintentar».

   Lo prueba la tarea 4.
3. **Archivo de la galería borrado o movido antes de subirse.** La cola trabaja con su copia en el directorio de la app. Si la copia falta, esa entrada queda fallada con su motivo y no bloquea a las demás. Lo prueba la tarea 4.
4. **Recuerdo `private` de otra persona.** Ni sus fotos ni sus vídeos salen en `GET …/videos`, en el álbum ni en «Más fotos de este día» para nadie más. Las propias llevan `private: true` y el candado «Solo tú». Lo prueban las tareas 2 y 6.
5. **Volver atrás con el gesto de iOS o el botón de Android con cambios sin guardar.** Pasa en el editor de la parada, al difuminar, en «Añadir recuerdo» y en «Elegir fotos». Siempre sale el diálogo de descartar, y «Seguir editando» deja todo como estaba. Lo prueban la tarea 3 (el hook) y cada pantalla que lo usa.

---

## Estructura de archivos

```
packages/contracts/src/medios.ts  planes.ts  viajes.ts               (+ tests)
packages/ui/src/Toast.tsx  DiscardDialog.tsx  Button.tsx  TabBar.tsx  palette.ts (+ tests)
apps/api/src/modules/medios/application/video-use-cases.ts  photo-use-cases.ts  memory-access.ts
apps/api/src/modules/medios/http/routes.ts
apps/api/src/modules/planes/{domain,application,infrastructure}/…   # travel_note
apps/api/src/modules/viajes/{application,infrastructure}/…           # travel_note
apps/mobile/src/lib/toast.tsx                                         # ToastProvider, useToast
apps/mobile/src/navigation/useConfirmDiscard.ts
apps/mobile/src/features/medios/queue/  uploadQueue.ts  syncUploads.ts  UploadsSync.tsx  useUploads.ts  UploadsBanner.tsx  UploadsSheet.tsx
apps/mobile/src/features/medios/  useTripMedia.ts  AlbumScreen.tsx  DayGridScreen.tsx  MoveSheet.tsx  saveToLibrary.ts  AddSheet.tsx  PickMediaScreen.tsx  StopMediaSection.tsx  MemoryMenu.tsx
apps/mobile/src/features/viajes/  TimelineScreen.tsx  TimelineHeader.tsx  LegRow.tsx  StopCardScreen.tsx
apps/mobile/src/features/planes/publish/  autosave.ts  StopMediaScreen.tsx  PeopleSheet.tsx  missing.ts  PreviewStep.tsx  draftPreview.ts
apps/mobile/src/features/planes/mine/FixPlanScreen.tsx  fixProgress.ts
apps/mobile/src/features/planes/  PlanFooter.tsx  UsePlanScreen.tsx  lastTarget.ts
apps/mobile/app/viajes/[tripId]/anadir.tsx  subidas.tsx  fotos/dia/[dayNumber].tsx
apps/mobile/app/publicar/[planId]/fotos/[stopId].tsx
apps/mobile/e2e/*.yaml  apps/mobile/e2e/contar-toques.mjs
docs/fases/fase-6c-checklist.md
```

---

### Task 1: Deuda de la 6a que toca esta fase

**Files:**
- Modify (según cada punto): `apps/mobile/src/features/{medios,planes,guardados,viajes}/**`, `apps/api/src/modules/planes/**`, `docs/fases/fase-6a-checklist.md`, `docs/fases/fase-6c-checklist.md` (nuevo).

**Interfaces:**
- Produces: `docs/fases/fase-6c-checklist.md`, con las secciones «Criterios», «Pruebas en el móvil» y «Pendiente».

Puntos de `fase-6a-checklist.md` → «Pendiente» que se arreglan aquí, primero los que nota el usuario. Los que esta fase rehace de todas formas, como el autoguardado del borrador, el carrete, la cola o la corrección de un plan, se marcan «→ 6c, tarea N» y no se tocan aquí.

- [ ] **Step 1: tests que fallan, uno por punto:**
  - borrar un recuerdo y salir de la pantalla antes de la respuesta: el error se captura y sale un aviso, en lugar de un rechazo sin capturar;
  - un error de carga del diario con datos ya guardados en caché sale como banner sobre la lista, no encima de cada tarjeta;
  - mientras se busca la ubicación, «Cambiar» y «Hacer foto» están apagados;
  - si «Añadir a un viaje» pierde el foco después de enviar bien, el botón vuelve a estar activo;
  - sin red, «Mover a otro día» sale apagado con el motivo de la fase 5;
  - las fotos rechazadas dicen su parada: la respuesta del rechazo lleva `stopId` por medio, y la app lo muestra. Lo necesita la tarea 17.
  - **Usar un plan, idempotente:**
    - `POST /v1/planes/{planId}/usar` acepta la cabecera `Idempotency-Key` (UUID);
    - la misma clave en la misma cuenta, durante 24 h, devuelve la primera respuesta sin crear nada;
    - la app manda una clave por intento.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. Si la idempotencia necesita tabla, va en `planes.use_requests (profile_id, key, response jsonb, created_at)` con clave única `(profile_id, key)`.
- [ ] **Step 4:** crea `docs/fases/fase-6c-checklist.md` y marca en la de la 6a lo resuelto y lo que pasa a la 6c.
- [ ] **Step 5:** en verde, incluido `test:int` en Docker.
- [ ] **Step 6: commit:** `chore(fase-6c): deuda de la 6a`.

### Task 2: Contratos y API: vídeos del viaje, `private` y nota del tramo

**Files:**
- Modify: `packages/contracts/src/medios.ts`, `planes.ts`, `viajes.ts` (+ tests).
- Modify: `apps/api/src/modules/medios/application/{video-use-cases,photo-use-cases,memory-access}.ts`, `video-repository.ts` (+ contrato, en memoria y Drizzle), `http/routes.ts`.
- Modify: `apps/api/src/modules/planes/{domain/draft.ts,domain/plan.ts,application/use-plan.ts,infrastructure/schema.ts,infrastructure/drizzle-plan-repository.ts}` y `apps/api/src/modules/viajes/{infrastructure/schema.ts,…}`, el puerto de crear paradas desde un plan en `app.ts` y la migración nueva.
- Modify: `apps/api/src/app.int.test.ts`, el cliente generado y la maqueta (`apps/mobile/src/maqueta/**`).

**Interfaces:**
- **Contratos:**
  - `listVideosRoute`: `GET /v1/viajes/{tripId}/videos?limit&cursor` → `{ videos: Video[]; nextCursor: string | null }`. Mismo orden, cursor y `limit` por defecto que `fotos`.
  - `updateVideoRoute`: `PATCH /v1/viajes/{tripId}/videos/{videoId}`, cuerpo `PhotoPlacementSchema` (`{ dayNumber, stopId }`) → `Video`.
  - `PhotoSchema` y `VideoSchema` ganan `private: boolean`.
  - `TravelToNextSchema` gana `note: z.string().trim().max(200).nullable()`. En la entrada es opcional (si falta, `null`); en la salida va siempre.
  - `StopSchema` (viajes) gana `travelNote: z.string().max(200).nullable()`. Es solo de salida: las entradas de parada del viaje no lo aceptan.
- **API:**
  - `listVideos(deps, profileId, tripId, { limit, cursor })`;
  - `updateVideo(deps, profileId, tripId, videoId, placement)`, con los permisos de `updatePhoto`: quien lo subió o el organizador, y la colocación contrastada con `checkPlacementInTrip`;
  - `VideoRepository.listPage(tripId, { after, limit })` y `VideoRepository.updatePlacement(id, placement)`.
- **`private`:** es verdadero cuando `memoryId` apunta a un recuerdo `private`. Se calcula con una consulta de los ids de recuerdos `private` del viaje, sin columna nueva.
- **Migración:** `travel_note text null` en las paradas de los planes (versiones y borrador) y en `viajes.stops`.
- **Usar un plan:** el puerto que crea las paradas del viaje desde un plan recibe `travelNote` (la `note` de `travelToNext`) y la guarda. La línea «Después: …» de las notas de la parada se sigue escribiendo (`use-plan.ts:30`).

- [ ] **Step 1: tests de contratos que fallan:**
  - `TravelToNextSchema` acepta `{ mode, minutes }` sin `note` y la deja en `null`;
  - rechaza una `note` de 201 caracteres;
  - `StopSchema` exige `travelNote`;
  - `PhotoSchema` y `VideoSchema` exigen `private`.
- [ ] **Step 2: tests de casos de uso que fallan:**
  - `listVideos`:
    - devuelve los vídeos del viaje paginados;
    - omite los de un recuerdo `private` ajeno;
    - marca `private: true` los de un recuerdo `private` propio;
    - si quien pide no es miembro, 404.
  - `updateVideo`:
    - mueve el vídeo de quien lo subió y el de cualquiera si lo pide el organizador;
    - si lo pide otro viajero, 403;
    - una parada de otro día da 422, igual que en las fotos.
  - `listPhotos` marca `private` igual que `listVideos`.
  - `usePlan` copia la `note` de cada tramo a `travelNote` de la parada creada, y `null` donde no hay.
  - Guardar y leer un borrador conserva `travelToNext.note`, y la ficha pública la devuelve.
- [ ] **Step 3:** comprueba que fallan.
- [ ] **Step 4:** implementa: contratos, casos de uso, repos (los dos tipos y su test de contrato), rutas, migración, puerto, `pnpm contracts:generate` y maqueta.
- [ ] **Step 5: casos en `app.int.test.ts`:**
  - vídeo subido, listado y movido;
  - `private` en fotos y vídeos;
  - nota del tramo de ida y vuelta: borrador, publicar, ficha, usar y parada del viaje.

  Se pasan en Docker.
- [ ] **Step 6:** en verde.
- [ ] **Step 7: commit:** `feat(fase-6c): lista y mover vídeos, privacidad visible y nota del tramo`.

### Task 3: Piezas comunes: aviso breve, descartar, motivo del botón apagado y pestañas con texto

**Files:**
- Create: `packages/ui/src/Toast.tsx`, `packages/ui/src/DiscardDialog.tsx` (+ tests), `apps/mobile/src/lib/toast.tsx`, `apps/mobile/src/navigation/useConfirmDiscard.ts` (+ tests).
- Modify: `packages/ui/src/Button.tsx`, `TabBar.tsx`, `palette.ts`, `index.ts` (+ tests); `apps/mobile/app/_layout.tsx` (monta `ToastProvider`); `apps/mobile/app/viajes/[tripId]/(pestanas)/_layout.tsx`.

**Interfaces:**
- Produces:
  - `Toast` (`@app/ui`): `{ message: string; action?: { label: string; onPress: () => void } }`.
  - `useToast()` (`src/lib/toast.tsx`): devuelve `show({ message, action?, durationMs? })`; `durationMs` vale 4000 por defecto. Hay un solo aviso a la vez, y uno nuevo sustituye al anterior. Va encima de la barra de pestañas (`useTabBarClearance`) y se anuncia con `accessibilityLiveRegion`.
  - `DiscardDialog` (`@app/ui`): `{ visible; title: string; onKeep(): void; onDiscard(): void }`, con los botones «Seguir editando» (secundario) y «Descartar» (peligro). Sigue el boceto `Descartar`.
  - `useConfirmDiscard(dirty: boolean, kind: "stop" | "blur" | "memory" | "pick")` devuelve `{ dialog: ReactNode; allowLeave(): void }`.
    - Se apoya en `usePreventRemove` (`@react-navigation/native`, que ya trae `expo-router`), así que salta con la flecha, el atrás de Android y el gesto de iOS.
    - `allowLeave()` deja salir después de guardar.
    - Títulos:
      - `stop`: «¿Descartar los cambios de la parada?»
      - `blur`: «¿Descartar el difuminado?»
      - `memory`: «¿Descartar el recuerdo?»
      - `pick`: «¿Descartar la selección?»
  - `Button` gana `disabledReason?: string`: con el botón apagado, la pinta en una línea de `textSecondary` debajo, y el lector de pantalla la lee como pista del botón.
  - `TabBar` gana `showLabels?: boolean`. Con él, cada pestaña lleva su título bajo el icono y la elegida va en `accent`. Las pestañas del viaje lo usan; la barra principal no cambia.

- [ ] **Step 1: tests que fallan:**
  - `Toast` pinta el mensaje y la acción, y la acción llama a `onPress`;
  - `show` dos veces deja solo el segundo aviso, que se va a los 4000 ms;
  - `Button` con `disabled` y `disabledReason` pinta la línea; sin `disabled`, no la pinta;
  - `TabBar` con `showLabels` pinta «Plan», «Hoy», «Cartera» y «Gastos»;
  - `useConfirmDiscard`:
    - con `dirty` falso, volver sale sin diálogo;
    - con `dirty` verdadero, sale el diálogo con el título de su `kind`;
    - «Seguir editando» no navega; «Descartar» completa la acción de salir;
  - **`palette.test.ts`:** `warning` sobre `background` y sobre `warningLight` tiene un contraste de 4,5:1 o más. Si no llega, se oscurece `warning` en `palette.ts`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y monta `ToastProvider` en la raíz.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): avisos, diálogo de descartar, motivo del botón apagado y pestañas con texto`.

### Task 4: Cola de subidas persistente

**Files:**
- Create: `apps/mobile/src/features/medios/queue/{uploadQueue,syncUploads,useUploads}.ts`, `UploadsSync.tsx` (+ tests).
- Modify: `apps/mobile/src/features/medios/index.ts`, `apps/mobile/app/_layout.tsx` (monta `UploadsSync` junto a `ExpensesOutboxSync`), `apps/mobile/src/features/medios/upload.ts`, `api.ts`.

**Interfaces:**
- Consumes: `kvStore` y `addAccountDataCleaner` de `sinconexion`; `uploadPhoto`, `photoForm` y `localFilePart`; la subida de vídeo en dos pasos (`POST /videos`, después `PUT …/video`); la subida de fotos del borrador (`uploadDraftPhotoRoute`); `POST /recuerdos`.
- Produces:
  - **Tipos:**
    ```ts
    type UploadTarget =
      | { kind: "memory"; tripId: string; memoryId: string; input: MemoryInput }
      | { kind: "tripPhoto"; tripId: string; photoId: string; dayNumber: number | null; stopId: string | null; memoryId: string | null; takenAt: string | null; width: number; height: number }
      | { kind: "tripVideo"; tripId: string; videoId: string; dayNumber: number | null; stopId: string | null; memoryId: string | null; durationSeconds: number; posterUri: string }
      | { kind: "draftPhoto"; planId: string; mediaId: string; stopId: string; width: number; height: number };
    type UploadEntry = {
      id: string;                    // = photoId | videoId | mediaId | memoryId, elegido por el móvil (UUID v7)
      target: UploadTarget;
      fileUri: string | null;        // copia en documentDirectory/uploads/<profileId>/; null en "memory"
      thumbUri: string | null;
      status: "queued" | "uploading" | "done" | "failed";
      progress: number;              // 0..1
      error?: string;                // texto para la persona
      failures: number;
      queuedAt: string;
    };
    ```
  - **Funciones de la cola** (`uploadQueue.ts`):
    - `uploadsKey(profileId)` devuelve `` `uploads.${profileId}.v1` ``;
    - `enqueueUploads(profileId, items: NewUpload[]): Promise<void>` copia cada archivo con `FileSystem.copyAsync` antes de guardar la entrada;
    - `listUploads(profileId)`, `retryUpload(profileId, id)`, `removeUpload(profileId, id)`, `cancelAll(profileId, tripId)`, `subscribeUploads(listener)`.
  - **Envío:** `syncUploads(profileId): Promise<void>` envía en orden, de una en una.
    - Un recuerdo va antes que sus medios.
    - Cuando una entrada termina, se borran sus archivos copiados y se invalidan las query keys de fotos, vídeos, diario y borrador según el `target`.
  - **Estado para las pantallas:** `useUploads(scope: { tripId } | { planId })` devuelve `{ items: UploadEntry[]; total; done; failed; waitUntil: number | null }`.
  - **Montaje:** `UploadsSync` reanuda al abrir la app, al volver la red (NetInfo) y al pasar a primer plano (`AppState`), como `ExpensesOutboxSync`.
- **Reglas:**
  - **Errores pasajeros** (sin red, 5xx, 408): la entrada vuelve a `queued` y espera al siguiente disparo.
  - **429:** lee `Retry-After`, guarda `waitUntil` y programa la reanudación.
  - **409 `ID_CONFLICT`:** la entrada falla con «Ya existe otra con ese id». En un reintento con los mismos bytes, el servidor devuelve lo guardado y cuenta como hecho.
  - **Errores definitivos** (4xx que no son 408 ni 429): `failed`, con el texto del error (`FILE_TOO_LARGE`, `VIDEO_TOO_LONG`, etc.).
  - **Pasajeros seguidos:** con 5 o más fallos, `failed`.
  - **Copia que falta:** `failed` con «El archivo ya no está en el móvil».
  - **Progreso:** el de `uploadFile` (`src/lib/uploadFile.ts`). Si no lo da, se añade con `FileSystem.createUploadTask`.
  - **Al cerrar sesión:** `addAccountDataCleaner` borra la cola y la carpeta de la cuenta.

- [ ] **Step 1: tests que fallan** (con `kvStoreMock`, `fileSystemMock` y `netInfoMock`):
  - encolar dos fotos y un recuerdo y sincronizar: primero el recuerdo, después las fotos, todas en `done`, y los archivos copiados se borran;
  - **red caída a la mitad** (foco de revisión 2): la tercera queda `queued`; al volver la red se reanuda sola y no repite las hechas;
  - una entrada `uploading` encontrada al arrancar, de una app cerrada a mitad, se reenvía con el mismo id;
  - un 429 con `Retry-After: 45` deja `waitUntil` a 45 s y reanuda después;
  - un 413 deja `failed` con su texto y la siguiente sigue;
  - **copia que falta** (foco 3): `failed` con «El archivo ya no está en el móvil», y las demás siguen;
  - `retryUpload` devuelve una `failed` a `queued`; `removeUpload` la quita y borra su copia; `cancelAll` quita las de ese viaje;
  - cerrar sesión borra `uploads.<profileId>.v1`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y pasa la subida actual de fotos (`uploadPickedPhoto`) a encolar en lugar de subir en la pantalla.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): cola persistente de subidas`.

### Task 5: Aviso y hoja de la cola en el viaje

**Files:**
- Create: `apps/mobile/src/features/medios/queue/{UploadsBanner,UploadsSheet}.tsx` (+ tests), `apps/mobile/app/viajes/[tripId]/subidas.tsx` (hoja, `presentation: "formSheet"`).
- Modify: `apps/mobile/src/features/medios/pickVideo.ts`, `index.ts`; las rutas de las pestañas del viaje (pasan el aviso como prop); `apps/mobile/comparar.json`.

**Interfaces:**
- Consumes: `useUploads`, `retryUpload`, `removeUpload` y `cancelAll` (tarea 4).
- Produces:
  - `UploadsBanner({ tripId, onOpen })`. Sin entradas pendientes ni falladas, no pinta nada. Si no:
    - «Subiendo {{done}} de {{total}}»;
    - si hay fallos: «{{count}} sin subir · Reintentar»;
    - con `waitUntil`: «Seguimos en {{seconds}} s», con cuenta atrás.
  - `UploadsSheet({ tripId })`, fiel al boceto `ColaSubidas`:
    - cada entrada muestra su miniatura y su estado («En cola», «Subiendo 40 %», «Subida» o el motivo del fallo), con «Reintentar» y «Quitar» en las falladas;
    - abajo, «Cancelar todo»;
    - las miniaturas falladas llevan borde `warning`.

- [ ] **Step 1: tests que fallan:**
  - el aviso con 3 de 12 dice «Subiendo 3 de 12»;
  - con 2 falladas añade «2 sin subir · Reintentar», y tocarlo reintenta las dos;
  - con `waitUntil` a 45 s dice «Seguimos en 45 s» y baja cada segundo;
  - la hoja pinta los cuatro estados, y «Quitar» y «Cancelar todo» llaman a la cola;
  - **sin red:** el botón de subir sigue activo y dice «Se subirán al volver la conexión»;
  - **vídeo:** mientras el móvil lo recodifica, la entrada dice «Preparando vídeo…», y la opción de elegirlo dice «Vídeo (máx. 30 s)».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa. El aviso va fijo en las cuatro pestañas del viaje y en el álbum.
- [ ] **Step 4:** añade `ColaSubidas` a `comparar.json` y compara.
- [ ] **Step 5:** en verde.
- [ ] **Step 6: commit:** `feat(fase-6c): aviso y hoja de la cola de subidas`.

### Task 6: Colección única de fotos y vídeos, y álbum del viaje

**Files:**
- Create: `apps/mobile/src/features/medios/useTripMedia.ts` (+ test), `AlbumScreen.tsx` (sustituye a `PhotosScreen.tsx`).
- Modify: `apps/mobile/src/features/medios/{api,usePhotos,tripMedia,album,DiaryScreen,PhotosEntry,index}.ts(x)`, `apps/mobile/app/viajes/[tripId]/fotos/index.tsx`, `apps/mobile/src/locales/es.json`, `comparar.json`.

**Interfaces:**
- Consumes: `listVideosRoute`, `updateVideoRoute` y `private` (tarea 2).
- Produces:
  - **Tipo:**
    ```ts
    type TripMedia = {
      id: string; kind: "photo" | "video"; dayNumber: number | null; stopId: string | null;
      takenAt: string | null; memoryId: string | null; private: boolean; mine: boolean;
      uploadedBy: string | null; width: number; height: number; durationSeconds: number | null;
    };
    ```
  - `useTripMedia(tripId)` devuelve `{ media: TripMedia[]; byDay: Map<number | null, TripMedia[]>; isLoading; error }`.
    - Junta `usePhotos` y `useVideos`, las dos paginadas hasta el final, ordenadas por `takenAt` y luego por id.
    - Query keys: `["videos", tripId]`, con su entrada en `PhotosCacheReset`.
  - `useMoveMedia(tripId)` y `useDeleteMedia(tripId)`: mueven y borran fotos y vídeos según `kind`.
- **Álbum** (`AlbumScreen`, boceto `FotosViaje`):
  - título «Fotos del viaje»;
  - un grupo por día con sus fotos y vídeos;
  - el grupo «Sin día», antes «Sin ubicación», con borde `warning` y el modo «Seleccionar» para «Colocar {{count}} en…»;
  - candado y etiqueta «Solo tú» en los medios `private`;
  - el aviso de la cola (tarea 5) arriba;
  - «+N» y el título de cada día abren la rejilla completa del día (tarea 7).
- **Diario:** sale de `useTripMedia` y de los recuerdos. Es la misma colección en tarjetas con nota.

- [ ] **Step 1: tests que fallan:**
  - `useTripMedia` junta 3 fotos y 2 vídeos en un solo orden y los agrupa por día, con los de día nulo bajo `null`;
  - el álbum pinta los grupos y «Sin día»;
  - un medio `private` lleva «Solo tú»; uno ajeno nunca aparece, porque la API no lo devuelve;
  - «Seleccionar» en «Sin día» con 2 elegidas y «Colocar 2 en…» abre el selector y mueve las dos;
  - el título de la pantalla es «Fotos del viaje».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa, actualiza la maqueta y añade `FotosViaje` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): las fotos y los vídeos del viaje en una sola colección`.

### Task 7: Rejilla del día y visor con acciones

**Files:**
- Create: `apps/mobile/src/features/medios/{DayGridScreen,MoveSheet}.tsx`, `saveToLibrary.ts` (+ tests), `apps/mobile/app/viajes/[tripId]/fotos/dia/[dayNumber].tsx`.
- Modify: `apps/mobile/src/features/medios/{MediaViewer,PhotoViewerScreen,StopPicker,preparePhoto}.tsx`, `apps/mobile/package.json` (`expo-media-library`, con `expo install`), `app.json` (texto del permiso), `comparar.json`.

**Interfaces:**
- Consumes: `useTripMedia`, `useMoveMedia` y `useDeleteMedia` (tarea 6); `useToast` (tarea 3).
- Produces:
  - `MoveSheet({ tripId, media: TripMedia[], onDone })`: la hoja «Mover», que reutiliza `StopPicker`. Los días van en fila horizontal, con el detectado en el centro, y debajo las paradas del día. «Mover» aplica a todos los medios.
  - `saveToLibrary(uri): Promise<"saved" | "denied">`:
    - pide el permiso de escritura (`requestPermissionsAsync(true)`) solo en el primer uso;
    - si se deniega, sale un aviso con el motivo.
  - `MediaViewer` gana tres acciones, «Mover», «Guardar en el móvil» y «Borrar», más ampliar con pellizco y doble toque (gesture-handler y reanimated).
    - Mover y borrar salen solo en lo propio y para el organizador, como hoy (`checkCanChange`).
    - Al borrar, el visor pasa al siguiente medio, o se cierra si era el último.
    - Ampliar tiene su botón equivalente: «Ampliar».
  - `DayGridScreen` (boceto `FotosDia`): todos los medios del día, con un modo «Seleccionar» que ofrece «Mover {{count}}» y «Borrar {{count}}».
  - **Fotos de la cámara:** una foto hecha con la cámara de la app se guarda también en el carrete (`saveToLibrary`). El permiso se pide al hacer la primera.

- [ ] **Step 1: tests que fallan:**
  - en el visor, mover la foto propia al día 3, parada 2, llama a `PATCH` y la foto aparece en el día 3;
  - un vídeo se mueve con `updateVideo`;
  - una foto ajena, para un viajero que no organiza, no tiene «Mover» ni «Borrar»;
  - borrar la 2.ª de 4 deja el visor en la que era la 3.ª;
  - «Guardar en el móvil» con permiso denegado avisa y no falla;
  - en la rejilla, «Seleccionar», elegir 3 y «Borrar 3» pide confirmación y borra las 3;
  - el doble toque amplía, y el botón «Ampliar» hace lo mismo.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `FotosDia`, `VisorAcciones` y `VisorAccionesB` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): corregir fotos y vídeos ya subidos`.

### Task 8: Hoja «Añadir» y elegir fotos y vídeos

**Files:**
- Create: `apps/mobile/src/features/medios/AddSheet.tsx`, `PickMediaScreen.tsx` (sustituye a `PickPhotosScreen.tsx`) (+ tests), `apps/mobile/app/viajes/[tripId]/anadir.tsx` (hoja).
- Modify: `apps/mobile/src/features/medios/{pickedPhotos,upload,placePhoto,index}.ts`, `apps/mobile/app/viajes/[tripId]/fotos/elegir.tsx`, `comparar.json`.

**Interfaces:**
- Consumes: `enqueueUploads` (tarea 4); `useConfirmDiscard(…, "pick")` (tarea 3).
- Produces:
  - `AddSheet({ tripId, dayNumber?, stopId? })` (boceto `HojaAnadir`) ofrece tres opciones:
    - «Hacer foto»;
    - «Elegir fotos y vídeos»;
    - «Escribir un recuerdo», que abre `diario/nuevo`.

    Con `stopId`, lo que se suba ya lleva día y parada, y no pasa por `PickMediaScreen`.
  - **Botón «Añadir» con cámara en la cabecera de Hoy, Cartera y Gastos,** como en el Plan (tarea 10): abre esta hoja. Llega a cada pestaña como prop desde su ruta.
  - `PickMediaScreen` (boceto `ElegirFotos2`):
    - **Selección:** todo lo elegido en la galería sale marcado. Fotos y vídeos se eligen juntos (`mediaTypes: ["images", "videos"]`, con las reglas de vídeo de la 6a).
    - **Grupos:** uno por día detectado. Lo que no tiene fecha del viaje va en «Otras fechas · se añadirán sin día», en lugar de quedar fuera como en `PickPhotosScreen.tsx:76,126`.
    - **Más fotos:** una celda «+» suma más sin perder la selección.
    - **Cambiar día o parada:** cada grupo tiene esta acción, que se aplica a todo el grupo.
    - **Pie:** sobre el botón va «Las verán los {{count}} viajeros». El botón es `primary` (`cta`) y dice «Añadir {{count}} fotos», o «Elige al menos una» apagado (`disabledReason`).
    - **Descartar:** volver con selección pide confirmación.

- [ ] **Step 1: tests que fallan:**
  - 5 elegidas en la galería salen las 5 marcadas;
  - 2 fuera de las fechas van a «Otras fechas · se añadirán sin día», y al añadir se encolan con `dayNumber: null`;
  - «+» con 2 más deja 7 marcadas;
  - «Cambiar día o parada» en un grupo de 3 los pasa al día 2, parada «Kinkaku-ji»;
  - con 4 viajeros dice «Las verán los 4 viajeros»;
  - **vuelta atrás:** con selección, volver muestra «¿Descartar la selección?»;
  - **desde una parada:** «Hacer foto» encola con `dayNumber` y `stopId` de esa parada, sin pasar por `PickMediaScreen`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `HojaAnadir` y `ElegirFotos2` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): hoja Añadir y elegir fotos y vídeos sin perder nada`.

### Task 9: La parada con sus fotos y «Mover a otro día»

**Files:**
- Create: `apps/mobile/src/features/medios/StopMediaSection.tsx` (+ test).
- Modify: `apps/mobile/src/features/viajes/StopCardScreen.tsx` (recibe la sección como prop), `apps/mobile/app/viajes/[tripId]/parada/[stopId].tsx`, `comparar.json`.

**Interfaces:**
- Consumes: `useTripMedia` (tarea 6), `AddSheet` (tarea 8), `useToast` (tarea 3) y el `MediaCarousel` de la 6a.
- Produces:
  - `StopMediaSection({ tripId, dayNumber, stopId })` (bocetos `ParadaFotos` y `ParadaFotosB`):
    - el carrusel de fotos y vídeos de la parada;
    - el botón «Añadir foto aquí», que abre `AddSheet` con `stopId`;
    - sin medios, un hueco compacto «+ Añadir fotos aquí», no el bloque de color de 168 px.
  - **«Mover a otro día»** pasa a ser una fila. Abre un selector de día y, al mover, sale el aviso «Parada movida al día {{day}} · Deshacer». Deshacer devuelve la parada a su día y su posición.

- [ ] **Step 1: tests que fallan:**
  - una parada con 3 fotos pinta el carrusel;
  - sin fotos pinta «+ Añadir fotos aquí»;
  - **3 toques:** «Añadir foto aquí», «Hacer foto» y aceptar la foto la encolan con su día y su parada;
  - mover la parada al día 3 muestra el aviso, y «Deshacer» la devuelve al día 2, posición 1;
  - sin red, la fila sale apagada con su motivo.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `ParadaFotos` y `ParadaFotosB` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): la parada enseña y añade sus fotos`.

### Task 10: Plan del viaje con cabecera de foto

**Files:**
- Create: `apps/mobile/src/features/viajes/{TimelineHeader,LegRow}.tsx` (+ tests).
- Modify: `apps/mobile/src/features/viajes/{TimelineScreen,ItineraryParts,format,openInMaps}.ts(x)` (fuera `PlanTodayTabs`), `apps/mobile/app/viajes/[tripId]/(pestanas)/index.tsx`, `apps/mobile/src/features/viajes/TripDetailsScreen.tsx` (sin la entrada al diario), `comparar.json` (sale `Timeline`, entra `TimelineFoto`).

**Interfaces:**
- Consumes: `travelNote` (tarea 2); `TabBar showLabels` (tarea 3); `UploadsBanner` (tarea 5). Desde la ruta, como props: la portada del día (`coverForDay`), los contadores y `onAdd`, que abre `anadir`.
- Produces:
  - `TimelineHeader({ trip, day, cover: { uri; headers } | null, photoCount, onAdd, onOpenAlbum, onOpenDiary, onOpenDetails })`:
    - **Foto:** la portada es la primera foto de la primera parada del día que tenga fotos; si no hay ninguna, el degradado de `coverGradientFor`.
    - **Sobre la foto:** fechas y viajeros, el título (que lleva a la ficha) y los enlaces «{{count}} fotos» y «Diario».
    - **Arriba a la derecha:** «Añadir» con cámara, en blanco.
    - **Días:** en una tarjeta que monta sobre la foto, con nombre y fecha.
  - `LegRow({ travel, travelNote, from, to })`:
    - **Distancia:** `formatTravel` de siempre, «≈ 2,7 km · 34 min a pie», o «≈ 6,3 km» por encima de 3 km.
    - **Nota:** si hay `travelNote`, va encima en una línea.
    - **«Cómo ir»:** abre la ruta en transporte público de `from` a `to`. Es `openDirections(from, to, "transit")` en `openInMaps.ts`: Apple Maps en iOS (`maps://?saddr=…&daddr=…&dirflg=r`) y Google Maps en Android y web (`https://www.google.com/maps/dir/?api=1&origin=…&destination=…&travelmode=transit`).
    - El último tramo del día no se pinta.
  - **Pantalla:**
    - debajo de la cabecera, «{{count}} paradas · ≈ {{amount}}» y el conmutador de vista como dos iconos;
    - la vista elegida se recuerda en el móvil (`kvStore`, `timelineView.<tripId>`);
    - la lista de paradas va sin tarjetas;
    - al final, el enlace «Editar itinerario».
  - **«Con fotos»:** las fotos sin parada del día van al final, en un bloque «Más fotos de este día».

- [ ] **Step 1: tests que fallan:**
  - con fotos en la 2.ª parada del día, la portada es su primera foto; sin fotos, el degradado;
  - el tramo de 2,7 km dice «≈ 2,7 km · 34 min a pie», y el de 6,3 km dice «≈ 6,3 km»;
  - con `travelNote`, se pinta «JR Nara desde la estación de Kioto · 150 ¥» encima;
  - «Cómo ir» llama a `openDirections` con las coordenadas de las dos paradas y `"transit"`;
  - el conmutador «Con fotos» se recuerda al volver a abrir la pantalla;
  - no hay fichas «Plan / Hoy», y las pestañas pintan su texto;
  - «Editar itinerario» lleva a `itinerario`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y compara con `TimelineFoto`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): Plan del viaje con cabecera de foto y Cómo ir`.

### Task 11: Diario: editar y borrar recuerdos, y añadir sin perder fotos

**Files:**
- Create: `apps/mobile/src/features/medios/MemoryMenu.tsx` (+ test).
- Modify: `apps/mobile/src/features/medios/{AddMemoryScreen,DiaryRow,DiaryScreen,memories}.tsx`, `apps/mobile/app/viajes/[tripId]/diario/*.tsx`, `comparar.json`.

**Interfaces:**
- Consumes: `PATCH` y `DELETE …/recuerdos/{id}`, que ya existen; `enqueueUploads` (tarea 4); `useConfirmDiscard(…, "memory")` (tarea 3).
- Produces:
  - **Menú del recuerdo:** `MemoryMenu({ memory, onEdit, onDelete })`, solo en los recuerdos propios. Tiene «Editar» (nota, parada y quién lo ve) y «Borrar», que pide confirmación.
  - **`AddMemoryScreen` en modo edición:** recibe `memoryId` y precarga el recuerdo.
  - **Fotos acumuladas:** la segunda foto de la cámara se suma a la primera, y cada miniatura tiene su «x».
  - **Guardar:** el recuerdo y sus medios van a la cola, así que la pantalla se puede cerrar enseguida.
  - **Botón apagado:** «Escribe una nota o añade una foto».

- [ ] **Step 1: tests que fallan:**
  - dos fotos con la cámara dejan 2 miniaturas; «x» en la primera deja la segunda;
  - **editar:** cambiar la nota y pasar el recuerdo a «Solo tú» llama a `PATCH` con `{ note, visibility: "private" }`;
  - borrar pide confirmación y quita la tarjeta;
  - **vuelta atrás:** con nota escrita, volver muestra «¿Descartar el recuerdo?»;
  - **guardar:** encola el recuerdo antes que sus fotos.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `RecuerdoMenu` y `RecuerdoMenuB` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): editar y borrar recuerdos sin perder fotos`.

### Task 12: Publicar: autoguardado, descartar y pasos 1 a 3

**Files:**
- Create: `apps/mobile/src/features/planes/publish/{autosave,missing}.ts` (+ tests).
- Modify: `apps/mobile/src/features/planes/publish/{hooks,DetailsScreen,StopsScreen,StopEditor,BlurScreen,ChooseTripScreen,steps,problems,parts}.ts(x)`, `apps/mobile/src/locales/es.json`, `comparar.json`.

**Interfaces:**
- Consumes: `putDraftRoute`, `kvStore`, `useConfirmDiscard` (`stop` y `blur`) y `Button.disabledReason` (tarea 3); `travelToNext.note` (tarea 2).
- Produces:
  - `useDraftAutosave(planId, draft)` devuelve `{ state: "saved" | "saving" | "failed"; retry(): void }`.
    - Guarda con un retardo de 2000 ms desde el último cambio. Usa `PUT` del borrador entero, como hoy.
    - Antes de cada `PUT`, deja una copia local en `draft.<profileId>.<planId>.v1`. Al abrir, si la copia es más nueva que la del servidor, se usa la copia.
    - Si falla, la cabecera dice «Sin guardar · Reintentar».
    - Sustituye a `useSaveOnLeave`.
  - `missingFor(step: 1 | 2 | 3 | 4, draft, extra?: { uploading: number }): Missing[]` (`missing.ts`), con `Missing = { key: string; label: string; target: { field: string } | { stopId: string } }`.
    - Se calcula con los valores actuales.
    - Junto a «Continuar» va «Te falta: {{labels}}», y cada falta lleva a su campo o a su parada.
    - El paso 4 suma «{{count}} fotos subiendo» cuando `uploading` es mayor que 0.
  - **Paso 1:** «Qué usaremos» es una lista con iconos informativos, sin casillas.
  - **Paso 2:**
    - se llama «Detalles»;
    - los 3 campos de consejo salen ya pintados;
    - «Gratis» es una línea de texto.
  - **Paso 3** (boceto `PublicarFalta`, con la barra de consejos, la fila de fotos por parada y el asa de ordenar):
    - «Falta tu consejo (opcional)» en tono neutro;
    - el precio se elige con fichas en la tarjeta, y hay «Aplicar a todas»;
    - los avisos que no son error van en `warning`.
  - **Editor de la parada:**
    - respeta la zona segura;
    - pregunta antes de descartar;
    - tiene el campo «Cómo llegar a la siguiente», de 200 caracteres como máximo, con el ejemplo «JR Nara desde la estación de Kioto, 2 paradas, 150 ¥». Se guarda en `travelToNext.note`.
  - **Difuminar:**
    - pregunta antes de descartar si hay trazos;
    - los círculos de cada trazo desaparecen al soltar;
    - se amplía con pellizco, y con su botón «Ampliar»;
    - «Guardar» muestra que está cargando.

- [ ] **Step 1: tests que fallan:**
  - escribir el título y esperar 2000 ms hace un `PUT`; escribir dos veces seguidas, solo uno;
  - un `PUT` fallido muestra «Sin guardar · Reintentar», y «Reintentar» lo repite;
  - con una copia local más nueva que la del servidor, se abre la copia;
  - en el paso 2, con el resumen corto y sin categoría, dice «Te falta: resumen, categoría», y tocar «categoría» lleva a su campo; al corregir, la falta desaparece;
  - en el paso 3, «Aplicar a todas» con «€» pone «€» en todas las paradas;
  - el editor de la parada guarda la nota del tramo; con 201 caracteres no deja guardar;
  - **vuelta atrás:** volver del editor con cambios muestra «¿Descartar los cambios de la parada?», y volver de difuminar con trazos, «¿Descartar el difuminado?».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `PublicarFalta` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): publicar sin perder nada y con lo que falta a la vista`.

### Task 13: Publicar: una pantalla por parada y pregunta de personas

**Files:**
- Create: `apps/mobile/src/features/planes/publish/{StopMediaScreen,PeopleSheet}.tsx` (+ tests), `apps/mobile/app/publicar/[planId]/fotos/[stopId].tsx`.
- Delete: `apps/mobile/src/features/planes/publish/{StopAlbumScreen,ChooseMediaScreen,PeopleScreen}.tsx` y las rutas `publicar/[planId]/elegir/[stopId].tsx` y `personas/[mediaId].tsx`. Lo que reutilicen pasa a `StopMediaScreen`.
- Modify: `apps/mobile/src/features/planes/publish/{useStopSelection,StopMedia,album,blurredCopies}.ts(x)`, `comparar.json`.

**Interfaces:**
- Consumes: `useTripMedia` (tarea 6); `enqueueUploads` con `draftPhoto` y `useUploads({ planId })` (tarea 4); la difuminación de la 6a; `useDraftAutosave` (tarea 12).
- Produces:
  - `StopMediaScreen({ planId, stopId })` (boceto `PublicarParada`):
    - **Rejilla:** las fotos y los vídeos del viaje de esa parada, sin nada marcado, más la tesela «Desde la galería», que sube por la cola.
    - **Selección:** «Elegir todas».
    - **Arriba:** la portada y el orden.
    - **Abajo:** «Siguiente parada», y «Listo» en la última.
    - **Ver en grande:** con pulsación larga y con el botón «Ver en grande».
    - **Aviso:** «Las fotos nuevas también se guardan en el álbum del viaje».
    - **Teselas de la galería:** muestran su progreso. Entran en la selección cuando la cola las da por hechas. Si fallan, ofrecen «Reintentar» y «Quitar».
    - **Difuminadas:** se ven en una sola tesela con la etiqueta «Difuminada».
  - `PeopleSheet({ photos, onDone(answers: Record<mediaId, "none" | "blurred" | "skip" | "permission">) })` (bocetos `PreguntaPersonas` y `PreguntaPersonasB`):
    - pregunta «¿Sale alguien en estas fotos?» y enseña las miniaturas;
    - «No sale nadie» responde `none` para todas;
    - o se marcan las que tienen personas, y para cada una se elige «Difuminar caras», «No publicar esta foto» o «Tengo su permiso»;
    - no se puede cerrar sin responder: ni deslizando ni con atrás.
  - **Regla estricta (spec §5.3):**
    - las marcadas en esta visita viven en el estado local;
    - al pulsar «Siguiente parada» o «Listo», se abre `PeopleSheet` solo con ellas;
    - después de responder, entran en `selection` con su `people`: `none`, `blurred` tras difuminar, o `permission`; las `skip` no entran;
    - las que ya estaban en el borrador no se vuelven a preguntar.
  - **Avisos:** el aviso de personas no sale en las `permission`. El texto dice «Puedes difuminar las caras».

- [ ] **Step 1: tests que fallan:**
  - nada sale marcado al entrar; «Elegir todas» marca las 6;
  - marcar 2 y pulsar «Siguiente parada» abre la hoja con esas 2; la hoja no se cierra sin responder;
  - «No sale nadie» las guarda con `people: "none"`;
  - **una de cada:** marcar una «Tengo su permiso» y otra «No publicar esta foto» guarda solo la primera, con `"permission"`;
  - **foco de revisión 1:** con 2 marcadas y sin responder, el autoguardado no las incluye, y al desmontar la pantalla no están en `selection`;
  - una foto «Desde la galería» que sigue subiendo no entra en `selection` hasta estar `done`;
  - tras difuminar, se ve una sola tesela con «Difuminada»;
  - «Ver en grande» abre el visor.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa, quita las rutas viejas y saca `EditarMediaParada` y `ElegirFotosPublicar` de `comparar.json`. Entran `PublicarParada`, `PreguntaPersonas` y `PreguntaPersonasB`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): una pantalla por parada y la pregunta de personas obligatoria`.

### Task 14: Publicar: paso 4 con vista previa real y entradas para publicar

**Files:**
- Create: `apps/mobile/src/features/planes/publish/{draftPreview.ts,PreviewStep.tsx}` (+ tests).
- Modify: `apps/mobile/src/features/planes/{PlanScreen,index}.tsx`, `publish/{ReviewScreen,Confirm}.tsx`, `apps/mobile/src/features/viajes/TripDetailsScreen.tsx` (prop `publishEntry`), `apps/mobile/app/viajes/[tripId]/ficha.tsx`, `comparar.json`.

**Interfaces:**
- Consumes: `missingFor(4, …)` (tarea 12); `useUploads({ planId })` (tarea 4).
- Produces:
  - `draftToPlanView(draft, media, trip): PlanView` (`draftPreview.ts`). Convierte el borrador al mismo tipo que pinta `PlanScreen`. Los medios del viaje se ven con sus cabeceras y las difuminadas, con las suyas.
  - `PlanScreen` gana `mode?: "live" | "preview"`. En `preview` no hay pie de usar ni de guardar, ni llamadas de lectura pública.
  - **Paso 4** (boceto `Publicar4Previa`):
    - la vista previa;
    - la casilla de la 6a;
    - el botón «Enviar a revisión»; apagado, con «Marca la casilla para enviar» o con «Te falta: {{count}} fotos subiendo».
  - **Entradas para publicar:**
    - «Publicar como plan» en la ficha del viaje, solo para quien organiza;
    - cuando `endDate` ya pasó, una invitación en el Plan del viaje: «¿Lo compartes como plan?» con «Publicar como plan».

- [ ] **Step 1: tests que fallan:**
  - `draftToPlanView` de un borrador de 3 paradas y 6 fotos da 3 paradas, con la portada elegida y las fotos en su orden;
  - el paso 4 pinta la vista previa, y con la casilla sin marcar dice «Marca la casilla para enviar»;
  - con 2 fotos en la cola dice «Te falta: 2 fotos subiendo»;
  - la ficha del viaje muestra «Publicar como plan» al organizador y no a un viajero;
  - con el viaje terminado, sale la invitación.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa, saca `Publicar4` de `comparar.json` y añade `Publicar4Previa`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): vista previa real antes de enviar a revisión`.

### Task 15: Corregir un plan rechazado en una pantalla

**Files:**
- Create: `apps/mobile/src/features/planes/mine/fixProgress.ts` (+ test).
- Modify: `apps/mobile/src/features/planes/mine/{FixPlanScreen,RejectedScreen,NewVersionScreen,state,parts}.tsx`, `apps/mobile/app/mis-planes/[planId]/corregir.tsx`, `comparar.json`.

**Interfaces:**
- Consumes: el `stopId` de las fotos rechazadas (tarea 1); `missingFor` (tarea 12).
- Produces:
  - `useFixProgress(planId, version)` devuelve `{ done: Set<string>; mark(key): void; reviewed(key, value: boolean): void }`. El estado se guarda en `kvStore`, en `fix.<profileId>.<planId>.<version>.v1`.
    - Un punto queda «Hecho» cuando se abre desde la lista y se guarda su parada o su campo.
    - `copied_content` y `other` tienen la casilla «Lo he revisado».
  - `FixPlanScreen` (boceto `CorregirUnico`):
    - la nota del revisor;
    - un punto por motivo, que abre directamente su parada o su campo; al guardar, se vuelve aquí;
    - la casilla;
    - «Enviar a revisión», que solo bloquean las faltas del servidor (`faltan`), nunca los «Hecho».
  - **`NewVersionScreen`:** tocar una parada ya no crea una versión. Hay un botón «Editar paradas».

- [ ] **Step 1: tests que fallan:**
  - un rechazo con «faltan precios» en 2 paradas muestra 2 puntos, y tocar el primero abre la parada;
  - al guardar la parada y volver, el punto dice «Hecho»;
  - «Lo he revisado» marca `other`;
  - con un punto sin hacer, «Enviar a revisión» sigue activo si el servidor no tiene faltas;
  - en «Nueva versión», tocar una parada no llama a `nueva-version`; «Editar paradas» sí.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `CorregirUnico` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): corregir un plan rechazado en una sola pantalla`.

### Task 16: Ficha del plan: «Usar este plan», guardar y «Añadir a mi día»

**Files:**
- Create: `apps/mobile/src/features/planes/PlanFooter.tsx`, `lastTarget.ts` (+ tests).
- Modify: `apps/mobile/src/features/planes/{PlanScreen,AddToMyDaySheet,StopCardScreen,planParts,parts}.tsx`, `apps/mobile/src/features/guardados/{hooks,index}.ts`, `apps/mobile/app/planes/[planId]/{index,guardado,a-mi-dia}.tsx`, `comparar.json`.

**Interfaces:**
- Consumes: `useToast` (tarea 3); `useSavedPlan` o el hook de `guardados` que ya sabe si un plan está guardado (se expone por `guardados/index.ts`, y la ruta lo pasa como prop).
- Produces:
  - `PlanFooter({ saved: boolean; onToggleSave; onUse })` (boceto `PlanUsar`):
    - «Usar este plan» como botón principal (`cta`);
    - el marcador como secundario, que refleja `saved` y alterna en el mismo sitio.
  - **Guardar:** no cambia de pantalla. Sale el aviso «Plan guardado · Añadir a lista». La pantalla `guardado` queda solo para cuando se vuelve de crear una cuenta.
  - **Un solo icono para guardar:** el marcador. El corazón desaparece de toda la feature.
  - **«Añadir a mi día»:** cierra la hoja y deja a la persona en el plan, con el aviso «Añadida al día {{day}} · Ver».
  - **Último destino:** `lastTarget.ts` guarda el último viaje y el último día elegidos (`kvStore`, `planTarget.<profileId>.v1`) y la hoja los propone.
  - **Tramos de la ficha:** debajo de cada uno va la `note` del autor, si hay.
  - **Estadística:** «Equilibrado · ritmo», sin reseñas, que son de la 6b.

- [ ] **Step 1: tests que fallan:**
  - un plan guardado pinta el marcador lleno; tocarlo lo quita sin navegar;
  - guardar muestra el aviso con «Añadir a lista»;
  - «Añadir a mi día» en el día 2 cierra la hoja y muestra «Añadida al día 2 · Ver», y «Ver» abre ese día del viaje;
  - al abrir la hoja otra vez, propone el mismo viaje y el día 2;
  - no hay ningún icono `heart` en `features/planes`;
  - un tramo con `note` la pinta.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y añade `PlanUsar` a `comparar.json`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): usar y guardar planes sin cambiar de pantalla`.

### Task 17: «Usar este plan» empieza por la fecha

**Files:**
- Modify: `apps/mobile/src/features/planes/{UsePlanScreen,TripChoice}.tsx` (+ tests), `apps/mobile/app/planes/[planId]/usar.tsx`, `comparar.json` (sale `AdaptarPlanGratis`, entra `UsarPlan`).

**Interfaces:**
- Consumes: las mismas llamadas de hoy, `GET …/usar/opciones` y `POST …/usar` (con `Idempotency-Key`, de la tarea 1).
- Produces (boceto `UsarPlan`):
  - **Arriba:** «¿Cuándo empiezas?», con «Viaje nuevo a {{city}}» elegido por defecto y la fecha de llegada a la vista. La fecha por defecto es mañana.
  - **Botón:** «Crear viaje con este plan». Crea el viaje con los días del plan.
  - **Opción secundaria:** debajo, «O añádelo a un viaje que ya tienes», con cada viaje donde cabe y el día desde el que cabe. Los que no encajan salen apagados y dicen por qué: «Tiene 3 días; el plan, 4».
  - **Con un viaje existente elegido,** el botón pasa a «Añadir al viaje».
  - **Al terminar,** se va al Plan del viaje con `router.dismissTo`, no con `dismissAll` + `replace` (`TripChoice.tsx:103`).

- [ ] **Step 1: tests que fallan:**
  - al entrar está elegido «Viaje nuevo a Kioto», con la fecha de mañana;
  - «Crear viaje con este plan» manda la llamada de viaje nuevo con esa fecha;
  - un viaje de 3 días con un plan de 4 sale apagado, con «Tiene 3 días; el plan, 4»;
  - elegir un viaje que cabe cambia el botón a «Añadir al viaje».
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3:** implementa y compara con `UsarPlan`.
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `feat(fase-6c): usar un plan empezando por la fecha`.

### Task 18: Coherencia: colores, botones apagados y textos

**Files:**
- Modify: `apps/mobile/src/features/gastos/ExpenseFormScreen.tsx`, `apps/mobile/src/features/identidad/**` (bienvenida), `apps/mobile/src/locales/es.json` y las pantallas que el barrido encuentre.

**Interfaces:**
- Consumes: `Button.disabledReason` (tarea 3).

- [ ] **Step 1: tests que fallan:**
  - **Gasto:** sin importe, el botón dice «Escribe el importe» debajo.
  - **Bienvenida:** dice «Publicar mis viajes para que otros los usen», y ningún texto de `es.json` contiene «ganar dinero».
  - **«Sin día», «Falta tu consejo» y el aviso de personas** usan `colors.warning`, no `colors.danger` ni `colors.cta`.
  - **«Añadir {{count}} fotos»** usa `variant="primary"`.
- [ ] **Step 2:** comprueba que fallan.
- [ ] **Step 3: barrido.** Busca con `grep` cada `disabled=` de un `Button` principal sin `disabledReason` en publicar, recuerdo, difuminar, gasto, usar plan y elegir fotos, y añádelo. Lo que caiga fuera de esa lista se apunta en «Pendiente».
- [ ] **Step 4:** en verde.
- [ ] **Step 5: commit:** `fix(fase-6c): colores y botones que dicen qué falta`.

### Task 19: Maestro, cuenta de toques y cierre

**Files:**
- Modify: `apps/mobile/e2e/{fotos,diario,publicar,planes,pestanas}.yaml`.
- Create: `apps/mobile/e2e/publicar-caso-estudio.yaml`, `apps/mobile/e2e/contar-toques.mjs` (+ test).
- Modify: `docs/fases/fase-6c-checklist.md`, `apps/mobile/comparar.json`, `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§9, la 6c pasa a «Hecha» al final).

**Interfaces:**
- Produces:
  - `contar-toques.mjs <flujo.yaml>` cuenta las órdenes `tapOn`, `longPressOn` y `doubleTapOn` del flujo y termina con código 1 si pasan de `--max`.
  - `publicar-caso-estudio.yaml` sigue la regla del spec §5.7:
    - va desde «Publicar» en Perfil hasta «Plan enviado a revisión»;
    - el caso son 3 paradas con 2 fotos cada una, y una de ellas con personas;
    - los campos de texto obligatorios empiezan vacíos.

- [ ] **Step 1:** escribe `publicar-caso-estudio.yaml` y comprueba `node apps/mobile/e2e/contar-toques.mjs apps/mobile/e2e/publicar-caso-estudio.yaml --max 20`.
  - Si da más de 20, apunta la cifra en la checklist y propón allí los valores por defecto que la bajarían, sin quitar la pregunta de personas ni la casilla (spec §5.7). El paso no se da por bueno a medias.
- [ ] **Step 2:** actualiza los flujos con los textos y rutas nuevos.
  - Añade un flujo de 3 toques para añadir una foto desde la parada.
  - Añade uno que, con cambios sin guardar, vuelve atrás en cada pantalla y comprueba el diálogo.
- [ ] **Step 3:** completa la checklist.
  - **Criterios:** los del spec §8.
  - **Pruebas en el móvil:** las de la 6c y las pendientes de la 6a:
    - criterios 2–15;
    - vídeo de 4K generado;
    - vídeo publicado descargado de R2 y sin ubicación;
    - texto de Teotihuacán;
    - `revisores.yml` en staging;
    - red cortada a mitad de subir 10 fotos.
  - **Pendiente:** lo aplazado.
- [ ] **Step 4:** `pnpm --filter @app/mobile comparar` con todos los bocetos de la fase y `check:maqueta` en verde.
- [ ] **Step 5:** en verde.
- [ ] **Step 6: commit:** `test(fase-6c): flujos de Maestro, cuenta de toques y checklist`.

**Después del plan, no lo hace un subagente:**
1. Las pruebas en el móvil con el usuario.
2. La prueba rápida en staging.
3. Con el sí del usuario: `revisores.yml` contra producción, la etiqueta `v0.7.0` y la prueba rápida en producción.
