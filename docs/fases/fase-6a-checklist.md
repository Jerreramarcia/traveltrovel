# Fase 6a · Marketplace de planes gratis, con fotos y vídeos: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md`, §7). Cada fila lleva su evidencia: un fichero de test o «prueba en el móvil». Los OK de las pruebas en el dispositivo los anota el usuario. Donde falta la prueba en el móvil, el criterio sigue en «pendiente».

Con esta fase cualquiera, también sin cuenta, descubre, busca y lee planes gratis con fotos y vídeos. Con cuenta los guarda, los ordena en listas y los usa en sus viajes. Quien hizo un viaje lo publica como plan eligiendo qué sale (y difuminando lo que quiera), con una revisión antes de publicarse. El viaje gana el itinerario con fotos y el diario de recuerdos. Añade a la API los módulos `planes` y `guardados` y amplía `medios` con vídeos, recuerdos y los medios de los planes.

## Criterios del spec (§7)

Rutas cortas: `api/` es `apps/api/src/modules/`, `app/` es `apps/mobile/src/features/`. «Int» es `apps/api/src/app.int.test.ts` (API compuesta como en producción).

| # | Criterio | Estado | Evidencia | OK del usuario |
| --- | --- | --- | --- | --- |
| 1 | Deuda de §2.1 resuelta con su test o apuntada; el CI sigue en verde | Hecho en código; el CI de la PR, pendiente | Tabla «Deuda de la fase 5», más abajo | |
| 2 | Sin cuenta: Descubrir, buscar «lisboa», leer el plan entero y, al guardar, se pide cuenta | Hecho en código; prueba en el móvil, pendiente (paso 5) | `app/planes/DiscoverScreen.test.tsx` («DiscoverScreen»), `SearchScreen.test.tsx`, `PlanScreen.test.tsx` («without an account: the notice and «Crear cuenta para guardarlo»…»), `NeedAccountScreen.test.tsx`; API: `api/planes/http/public-routes.test.ts` («se leen sin sesión…»). Flujo `apps/mobile/e2e/planes.yaml` (sin ejecutar) | |
| 3 | Descubrir muestra los seis planes de partida como destacados y por categoría, sin datos de relleno | Hecho en código; humo en staging y móvil, pendientes (pasos 4 y 5) | `api/planes/scripts/seed-plans.test.ts` («hay seis planes de partida y todos pasan el esquema») y `seed-plans.int.test.ts`; `app/planes/DiscoverScreen.test.tsx` («shows the featured plans and a row per category…») | |
| 4 | Buscar sin tildes ni mayúsculas por ciudad, título y nombre de parada; filtros; sin resultados | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/planes/application/public-use-cases.test.ts` («busca por texto sin distinguir mayúsculas ni tildes, y por una parada», «filtra por duración, categoría y destacados»), `api/planes/infrastructure/postgres-search-index.int.test.ts`; `app/planes/SearchScreen.test.tsx` y `FiltersScreen.test.tsx` | |
| 5 | Un plan guardado y una lista «Solo yo» en Guardados; en modo avión y con la app reabierta, el plan guardado se abre entero | Hecho en código; el modo avión, prueba en el móvil pendiente (paso 5) | `app/guardados/SavedScreen.test.tsx`, `NewListScreen.test.tsx`; `app/sinconexion/persistence.test.ts` («de los planes guarda solo la ficha de uno guardado…») y `prefetch.test.ts` («baja también lo de la cuenta (los planes guardados)…») | |
| 6 | Una lista de grupo la ve y edita otra persona del viaje, y deja de verla al salir | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/guardados/application/use-cases.test.ts` («una lista de grupo la ven y editan los miembros; tras salir, 404…»), `apps/api/src/app.guardados.test.ts` («guardados: listas»), int («saves plans and places and shares trip lists…») | |
| 7 | Un plan de 4 días desde el día 2 crea paradas en los días 2 a 5, detrás de las que había; «Nuevo viaje a <ciudad>»; «N viajeros» sube en uno | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/planes/http/use-routes.test.ts` («usar un plan»), `api/planes/domain/fit.test.ts`, int («uses a plan in a trip on one connection…»); `app/planes/UsePlanScreen.test.tsx` | |
| 8 | Publicar en cuatro pasos; parada sin foto; foto de otra persona del grupo; la vista previa sin localizadores, gastos sueltos ni nombres | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/planes/http/routes.test.ts` («la vista nunca lleva localizadores…», «copia a R2 la foto de otra persona del grupo…», «sin la casilla o sin categoría 422…; sin fotos se envía…»); `app/planes/publish/ChooseTripScreen.test.tsx`, `DetailsScreen.test.tsx`, `StopsScreen.test.tsx`, `ReviewScreen.test.tsx`. Flujo `apps/mobile/e2e/publicar.yaml` (sin ejecutar) | |
| 9 | El revisor rechaza marcando una parada sin precio; aviso; corregir, reenviar, aprobar y sale en Descubrir | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/planes/application/review-use-cases.test.ts` («aprobar», «rechazar»), `api/planes/http/review-routes.test.ts`; `app/planes/review/ReviewPlanScreen.test.tsx`, `app/planes/mine/RejectedScreen.test.tsx` y `FixPlanScreen.test.tsx` («puts the missing price, saves it and resends through step 4») | |
| 10 | Editar un publicado crea una versión nueva y la anterior sigue; ocultar lo quita de Descubrir y Buscar y quien lo guardó lo ve con aviso | Hecho en código; prueba en el móvil, pendiente (paso 5) | `api/planes/application/draft-use-cases.test.ts` («planes publicados»), `api/planes/http/public-routes.test.ts` («con la versión 2 en curso…», «un plan oculto…»); `app/planes/mine/NewVersionScreen.test.tsx`, `app/planes/PlanScreen.test.tsx` («a plan its author hid says so») | |
| 11 | Borrar la foto del viaje no rompe el plan publicado; borrar la cuenta del autor borra sus planes y fotos | Hecho en código; el borrado de la foto del viaje, prueba en el móvil pendiente (paso 5) | Int («makes a plan draft from a trip, sends it to review and publishes…»): tras aprobar, borra la foto del viaje que es portada y después el viaje entero, y la imagen y la miniatura de la portada siguen dando 200; la versión 2 se saca, se envía y se aprueba sin el viaje. Int («a new version keeps the published photos (also blurred) without the trip…»). Copia propia: `api/medios/application/plan-media.test.ts` («copia en R2 a plans/<plan>/<versión>/…», «PlanMediaStore.copyFromPlan»). Borrar la cuenta: `api/planes/http/account-routes.test.ts`, `api/planes/infrastructure/cleanup.test.ts`, int («uses a plan in a trip… and account deletion») | |
| 12 | Elegir fotos, marcar personas, difuminar tocando; sale difuminada en el plan y el diario sigue igual; lo no elegido no se publica | Hecho en código; el arrastre y el difuminado real, prueba en el móvil pendiente (paso 5) | `app/planes/publish/media.test.tsx` («Elegir qué se publica», «Foto con personas», «Difuminar»), `app/medios/blur.test.ts`; `api/planes/application/draft-use-cases.test.ts` («elegir fotos y vídeos», «original con copia difuminada»), `api/planes/http/routes.test.ts` («foto difuminada») | |
| 13 | Un vídeo de 30 s de iPhone y otro de Android se suben, se reproducen avanzando y ninguno conserva la ubicación (comprobado descargándolos de R2) | Pendiente: subida, reproducción y descarga, en el móvil y en staging (paso 5) | `apps/api/src/platform/video.test.ts` («stripVideoMetadata»), `api/medios/application/video-use-cases.test.ts` («uploadVideoFile (paso 2)», «getVideoFile»), int («keeps videos on one connection…»); `app/medios/pickVideo.test.ts`, `VideoPlayer.test.tsx`. Con un Android, sin dispositivo por ahora | |
| 14 | El plan del viaje «Con fotos» enseña las del diario y, si el viaje sale de un plan, las del plan | Hecho en código; prueba en el móvil, pendiente (paso 5) | `app/viajes/ItineraryPhotos.test.tsx` («Plan del viaje «Con fotos»»), `api/medios/application/diary-use-cases.test.ts` («mediaByStop») | |
| 15 | Recuerdo con cámara y nota en el diario, en su parada; «solo para mí» da 404 a otra persona | Hecho en código; la cámara, prueba en el móvil pendiente (paso 5) | `app/medios/AddMemoryScreen.test.tsx` («takes a photo with the camera and places it with the device location»), `DiaryScreen.test.tsx`; `api/medios/application/memory-use-cases.test.ts` («recuerdo private: …(404)»), `diary-use-cases.test.ts`, int («keeps memories, the diary and plan media…»). Flujo `apps/mobile/e2e/diario.yaml` (sin ejecutar) | |
| 16 | Las pantallas nuevas se comparan con sus bocetos (`comparar`) y se prueban en el iPhone | Pendiente (paso 5) | Las pantallas con boceto están en `apps/mobile/comparar.json`. No queda registrada una pasada de `comparar` de esta fase ni hay prueba en el iPhone, salvo la de viabilidad del difuminado y del vídeo | |

## Deuda de la fase 5 (§2.1, criterio 1)

| Punto | Evidencia |
| --- | --- |
| Sin red, desactivados con su motivo: editar reserva, colocar y borrar fotos, editar parada, archivar, eliminar y reabrir viaje, «Abrir en Mapas» | `BookingDetailScreen.test.tsx`, `PhotosScreen.test.tsx`, `PhotoViewerScreen.test.tsx`, `StopCardScreen.test.tsx`, `TripDetailsScreen.test.tsx` |
| 409 `ID_CONFLICT` con el mismo contenido en el servidor cuenta como hecho | `cartera/api.test.ts`, `medios/upload.test.ts` |
| 429 de una sincronización programa la reanudación | `gastos/offline/resumeSync.test.ts`, `gastos/ExpenseFormScreen.test.tsx`, `ExpensesOutboxSync.test.tsx` |
| La caché de imágenes se vacía al cerrar sesión o caducar | `app/medios/imageCache.test.ts` |
| Borrado en R2 que falla: reintentos y, si no, se apunta y lo barre el siguiente borrado | `apps/api/src/platform/retrying-file-storage.test.ts`, `api/medios/infrastructure/in-memory-pending-deletions.test.ts`, `drizzle-pending-deletions.int.test.ts`, int |
| Cuenta que no es la actual con más de 30 días sin entrar: se borra lo suyo | `app/sinconexion/staleAccounts.test.ts`, `OfflineProvider.test.tsx` |
| Deshacer la reclamación de una ficha borra las reservas privadas de esa cuenta en el viaje | `api/grupo/claim-guest.test.ts`, `api/cartera/application/cleanup.test.ts`, int |
| `BookingFormScreen` partido en piezas y con tests del borrado, abrir PDF y brillo en Android | `BookingFormScreen.test.tsx`, `openFile.test.ts`, `BookingCodeScreen.test.tsx` |

## Probar en dispositivo (paso 5, contra staging)

Con el túnel de Expo y una cuenta de prueba. Los criterios 6 y 15 necesitan dos personas.

- [ ] Criterios 2 a 5: explorar sin cuenta, buscar, filtrar, guardar, lista «Solo yo» y modo avión con la app cerrada.
  - OK:
- [ ] Criterios 6 y 7: lista de grupo entre dos personas; usar un plan en un viaje y en un viaje nuevo.
  - OK:
- [ ] Criterios 8 a 11: publicar con una foto difuminada y un vídeo de iPhone, revisar, rechazar, corregir y aprobar; versión nueva, ocultar y borrar la foto del viaje.
  - OK:
- [ ] Criterios 12 a 15: difuminar, vídeo, «Con fotos» y recuerdo con la cámara.
  - OK:
- [ ] Criterio 16: `pnpm --filter @app/mobile comparar` y repaso en el iPhone.
  - OK:

### Comprobaciones pendientes que los tests no cubren

- [ ] **Difuminar arrastrando** en el dispositivo (Skia): los círculos caen donde se toca y la foto publicada sale difuminada.
- [ ] **Vídeo en el dispositivo:** la exportación a 720p y el `PUT` del fichero. Probar también con un vídeo de prueba en 4K de unos 4 segundos.
- [ ] **Copia en R2 real** (en staging): la copia en streaming de fotos y vídeos al publicar solo se ha probado contra el almacenamiento en memoria.
- [ ] **Vídeo sin ubicación:** descargar de R2 el vídeo publicado y comprobar que no la tiene.
- [ ] **Visor de vídeos:** al cerrar, la pausa puede tocar un reproductor ya liberado.
- [ ] **Texto de los planes de partida (bloquea la etiqueta de producción):** verificar lo que se dice de subir a la Pirámide de la Luna de Teotihuacán (plan de Ciudad de México). Ver «Despliegue», paso 5.

## Decisiones de la ejecución

### API y datos

1. `sourcePlan` y `plan` entran en el contrato de viajes antes de que la API los rellene.
2. Las claves de R2 cuyo borrado falla se barren al principio del siguiente borrado; no hay cron.
3. Se acepta el evento `GuestClaimUndone` en vez de `MemberLeft`, que avisaría al grupo de una salida que no ocurre.
4. El ritmo de un plan es `tranquilo`, `medio` o `intenso`, como dice el esquema de los planes.
5. El vídeo se sube en dos pasos (datos y portada; después el fichero crudo) para caber en la memoria de un Worker. Las subidas a medias de más de 24 horas se borran en la siguiente.
6. Borrar la cuenta borra sus recuerdos privados y sus medios; los del grupo quedan sin autor.
7. Un recuerdo lleva fotos o un vídeo, no ambos. Un fichero que falta en R2 cuenta como ausente al copiar.
8. Los ficheros públicos de un plan no tienen límite por IP: se cachean un año. Revisar en la beta.
9. El borrador vive en su propia tabla (`plan_drafts`). El nivel de precio es obligatorio al enviar y la casilla sin marcar da 422. Los días vacíos se admiten en el borrador y no al enviar.
10. El aviso de aprobado o rechazado no lleva el plan: la app abre «Mis planes».
11. Los ficheros de una versión sin aprobar solo los ven su autor y quien revisa, con caché privada.
12. Borrar la cuenta borra también las listas de grupo que creó. Los miembros editan una lista; solo quien la creó cambia quién la ve o la borra.
13. La carga de los planes de partida no vuelve a publicar ni a destacar un plan que ya existe.
14. Se aceptan `sourceTripId` y el presupuesto del borrador, que enseña gasto real solo a su autor.
15. Ocultar un plan usa la columna `hiddenAt` (migración 0023).
16. «Destacar» está en la ficha pública, solo para revisores; la revisión no tiene boceto propio.
17. Las copias difuminadas recuerdan en el servidor de qué foto salen (migración 0024), y la API rechaza publicar el original «sin personas» si hay copia.
18. Una versión nueva copia en R2 (de plan a plan, con reintento y deshacer) lo que publicó la anterior y lo elige como medio del plan, con sus personas; las difuminadas siguen difuminadas. No depende del viaje: solo hace falta poder leerlo para enviar fotos nuevas suyas. Lo que se enseña de una versión publicada es lo que elige su selección (sin selección, nada).
19. Cada parada de un plan lleva su linaje (`origin_stop_id`, migración 0025): su propio id al crearse, el mismo en todas sus versiones. Un viaje hecho con el plan y un lugar guardado apuntan al linaje, así una versión nueva no los deja sin fotos ni consejo ni duplica el lugar. En los planes de partida, cada parada del JSON se casa con la de la versión anterior por nombre exacto y, si no, por el mismo día y posición.

### App

20. «Sin resultados» conserva el campo de búsqueda; la pantalla «Crea tu cuenta» no menciona compras.
21. La tira de destacados y las filas por categoría enseñan la primera página; la categoría elegida carga más.
22. La descarga de los planes guardados va después de la de los viajes, con tope por pasada.
23. Un dato guardado sin los campos nuevos se trata como vacío, sin descartar la caché.
24. «Añadir a mi día» es una ruta propia, y «Añadir a un viaje» está en la ficha.
25. La norma «sin enlaces de afiliados» del boceto se conserva.
26. En el borrador no se añade ninguna foto hasta que se elige; marcarla con personas la saca de lo elegido.
27. El tamaño del difuminado se elige con tres botones (pequeño, mediano, grande).
28. Los textos sobre gratuidad solo dicen lo que existe (no hay reseñas en 6a).
29. Sin el viaje de origen, el álbum de una parada del borrador enseña lo que el plan ya tenía y dice que no se pueden añadir fotos nuevas; al enviar, un 403 o 404 dice que solo las nuevas del viaje no pueden salir y ofrece quitarlas.

## Pendiente / revisar

Puntos menores aplazados durante la ejecución. Las marcas «Resuelto (6c)» y «→ 6c, tarea N» son de la fase 6c (ver `fase-6c-checklist.md`); las de «6b», de la fase 6b (ver `fase-6b-checklist.md`).

**Privacidad y datos**

- Si se quita la copia difuminada antes de enviar, el original vuelve a ser una foto normal. Un vídeo que falló se puede volver a añadir como «sin personas».
- Difuminar otra vez desde una copia cuyo original se borró da 404 (**resuelto en la 6b, tarea 1, para lo que el plan ya publicó, tal cual o solo difuminado**: parte de la copia del plan; en un plan que nunca se publicó sigue haciendo falta el viaje); una copia vieja sin elegir cuenta para el tope hasta enviar.
- Un MP4 fragmentado puede saltarse el tope de duración. La subida del fichero de vídeo no tiene límite de peticiones.
- Una foto difuminada en una parada quitada puede quedarse si falla la ordenación tras enviar (la aprobación la retira).
- En una versión nueva, si se cambia una foto que ya publicó el plan por su original del viaje en la misma parada y falla la ordenación tras enviar, pueden quedar las dos copias (la misma foto, sin efecto en la privacidad; la aprobación retira la que no se eligió).
- Servir un fichero de una versión publicada lee su selección (una consulta más por fichero; los ficheros se cachean un año).

**Planes y revisión**

- Usar un plan no es idempotente en la API (haría falta `Idempotency-Key`); en la app el botón se bloquea mientras envía. **Resuelto (6c, tarea 1).**
- El borrador no tiene revisión entre dos dispositivos (**resuelto, 6b, tarea 1**: `If-Match` y 412). Los guardados en cola no se ven y un fallo al salir se ignora (→ 6c, tarea 12).
- Descartar una versión nueva ya creada no está resuelto. Versiones sustituidas siguen marcadas como publicadas.
- Un plan cuyo borrado falla al borrar la cuenta se queda publicado, sin reintento, y el aviso no lleva su identificador.
- Las fotos rechazadas no dicen su parada (**resuelto, 6c, tarea 1**). Volver a difuminar en una versión nueva obliga a resubir; el país del plan queda vacío. Lo demás de la pantalla de corregir → 6c, tarea 15.
- Reintentar la subida de una foto del borrador la duplica (→ 6c, tareas 4 y 13). Recargar desde el viaje reinicia títulos de día y excursiones.
- Cursor manipulado vuelve a la primera página; consultas repetidas por tarjeta en las listas de planes y en las listas guardadas.
- El centro de un plan es un promedio simple (falla en el antimeridiano); un viaje archivado no sale para usar el plan pero la API lo acepta.
- El límite de lectura por IP se aplica también con sesión. **Resuelto (6b, tarea 1):** con sesión cuenta por perfil.
- La carga de los planes de partida es atómica por plan, no por ejecución.
- Una foto publicada que se movió de parada en el viaje se caía de una de las dos paradas al enviar la versión nueva. **Resuelto (6b, tarea 1).**

**App**

- Borrar un recuerdo tras salir de la pantalla no captura el error (**resuelto, 6c, tarea 1**); «Cambiar» y «Hacer foto» no se bloquean mientras se busca la ubicación (**ya se bloqueaban; 6c añade el test**).
- El diario muestra el error encima de lo ya guardado (**resuelto, 6c, tarea 1**). Las fotos hechas con la cámara no van a la galería (→ 6c, tarea 7). Falta el texto del permiso de ubicación para las builds propias.
- Si «Añadir a un viaje» pierde el foco tras enviar bien, el botón puede quedarse deshabilitado. **Resuelto (6c, tarea 1).**
- La lista de miniaturas guardadas no se actualiza sola; una ficha quitada de guardados se conserva en memoria hasta cambiar de cuenta.
- «Mover a otro día» sigue activo sin red (**resuelto, 6c, tarea 1**). La reanudación tras un 429 no comprueba que la cuenta siga activa. La purga de cuentas antiguas no borra una que solo tiene caché.
- En la maqueta, destacar no cambia la lista de partida.
- Detalles de código y de tests: helpers repetidos en las rutas, algún test que afirma poco y tokens sueltos.
- Siguen como estaban los demás pendientes de `docs/fases/fase-5-checklist.md`.

**Fuera del repo**

- En los ajustes de GitHub, mover el secreto de la base de datos de producción al entorno `production` y limitar las ramas de ese entorno (lo hace el usuario).

## Despliegue

Pendiente (tarea 19, pasos 3 a 6). Las migraciones **0023, 0024 y 0025** se aplican con este despliegue (la 0025 solo añade la columna `origin_stop_id`, que puede ser nula, a las paradas de los planes: una parada sin ella es su propio linaje).

1. PR de `fase-6a` a `main`; el CI en verde; mergea el usuario.
2. Tras el despliegue automático a staging (migra y carga los planes de partida): humo de `GET /v1/planes` sin sesión (seis planes) y `GET /v1/planes?q=lisboa`; flujo `revisores.yml` contra staging con la cuenta de prueba.
3. Prueba en el móvil (arriba).
4. Humo en staging antes de la etiqueta: publicar un plan con una foto de otra persona del grupo y una foto difuminada, aprobarlo y descargar de R2 las dos copias del plan (`plans/<plan>/<versión>/…`): se abren, la difuminada sale difuminada y ninguna lleva ubicación.
5. **Bloquea la etiqueta de producción:** verificar el texto de la Pirámide de la Luna de Teotihuacán en el plan de Ciudad de México (`contenido/planes/ciudad-de-mexico-4-dias.json`). Sin esta comprobación no se etiqueta.
6. Con el sí del usuario: `revisores.yml` contra producción, etiqueta `v0.7.0` (migra y carga los planes de partida) y humo de producción.

## Tests

Antes de la PR: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` y `pnpm format:check` en verde, y los de integración contra un Postgres desechable de Docker. Los flujos de Maestro (`apps/mobile/e2e/planes.yaml`, `publicar.yaml` y `diario.yaml`) no se ejecutan en el CI; `pnpm --filter @app/mobile lint:maestro` solo comprueba que se leen.
