# Fase 6b · Comunidad

Diseño: `docs/superpowers/specs/2026-12-30-fase-6b-comunidad-design.md`. Plan: `docs/superpowers/plans/2026-12-30-fase-6b-comunidad.md`. Cada tarea añade aquí lo suyo.

## Criterios

Los del spec §7. Los OK del móvil los anota el usuario; lo que no se ha probado en un dispositivo sigue sin marcar. No hay Android ni emulador en este equipo: los flujos de `apps/mobile/e2e/` se escriben y pasan `lint:maestro`, pero **no se ejecutan**.

- [x] 1. **Deuda:** los puntos de §2.1 están resueltos con su test o apuntados con su motivo (tarea 1, abajo). Falta verlo en el móvil (ver «Pruebas en el móvil») y el CI del PR.
- [ ] 2. Reseñar con foto.
- [ ] 3. Quién no reseña.
- [ ] 4. Editar y borrar.
- [ ] 5. «¿Qué tal fue?».
- [ ] 6. «Mejor valorados» y filtros.
- [ ] 7. Perfil público.
- [ ] 8. «Plan probado».
- [ ] 9. Fotos subidas en la 6b sin coordenadas.
- [ ] 10. Denunciar y moderar.
- [ ] 11. Retirar un plan.
- [ ] 12. Retirar una foto o quitar la insignia.
- [ ] 13. «Dejar de ver planes de X».
- [ ] 14. «Avisar de un cambio».
- [ ] 15. Listas públicas.
- [ ] 16. Borrar la cuenta.
- [ ] 17. Sin cuenta.
- [ ] 18. Prueba visual.

### Tarea 1 · Deuda de la 6a y la 6c (§2.1)

Lo que nota el usuario:

- [x] Una foto publicada que se movió de parada en el viaje sale en las dos paradas que la eligen al enviar la versión nueva: cada vez que el mismo medio del plan se repite en otra parada se copia, y la selección guardada apunta a la copia. `api/planes/application/draft-use-cases.test.ts` («una foto publicada que se movió de parada…»).
- [x] Volver a difuminar una foto que el plan publicó solo difuminada parte de su copia difuminada, también sin el viaje, en lugar de dar 404. `draft-use-cases.test.ts` («una foto que solo salió difuminada…»).
- [x] El candado «Solo tú» sale en el visor, en la hoja de personas y en la tarjeta de la vista previa del paso 4. `StopMediaScreen.test.tsx` («en el visor se ve que es «Solo tú»», «confirmado, se guarda como confirmado…»), `PeopleSheet.test.tsx` («PeopleSheet · «Solo tú»»), `ReviewScreen.test.tsx` («ya confirmado no falta nada, y la tarjeta lo enseña con su candado»).
- [x] Un borrador con fotos «Solo tú» elegidas sin confirmar las lista en «Te falta»; tocarlo abre la pregunta de la 6c: «Marcarlo» las guarda confirmadas y «No marcarlo» las quita. `ReviewScreen.test.tsx` («Publicar 4: lo de «Solo tú» elegido sin confirmar»).
- [x] El borrador guarda `summaryTouched` y `categoriesTouched` (migración 0028): un resumen o una categoría que el autor vació siguen vacíos en la siguiente visita. `DetailsScreen.test.tsx`, `api/planes/http/routes.test.ts`.
- [x] Un recuerdo en cola que no se pudo subir se abre («Editar»), se edita sin red y vuelve a la cola; «Quitar» pregunta antes. `UploadsSheet.test.tsx` («un recuerdo que no se pudo subir»), `AddMemoryScreen.test.tsx`.
- [x] Sin red, el motivo («Necesita conexión») se lee en las acciones del visor y en las filas de los detalles del viaje. `PhotoViewerScreen.test.tsx`, `TripDetailsScreen.test.tsx`.

Robustez:

- [x] `PUT /v1/mis-planes/{planId}/borrador` con `If-Match` (el `updatedAt` del borrador): si otro dispositivo guardó después, 412 `PRECONDITION_FAILED`; la app recarga el borrador y lo dice con el Toast. `routes.test.ts` («borrador desde dos dispositivos (If-Match)»), `autosave.test.tsx`, `contracts/src/planes.test.ts`.
- [x] Leer planes cuenta por perfil con sesión y por IP sin ella (`publicReadPerProfile`, 30 por minuto). `public-routes.test.ts`, `rate-limit-policies.test.ts`.
- [x] Una clave de `use_requests` de más de 24 h se puede volver a usar, y cada reserva borra hasta 100 caducadas. `plan-repository.contract.ts` (memoria e int).
- [x] Una clave sin respuesta a los 2 min se da por abandonada y se reintenta. `use-routes.test.ts`, `plan-repository.contract.ts`.
- [x] `TripDeleted` borra las filas de `plan_uses` de ese viaje sin bajar `uses`. `infrastructure/cleanup.test.ts`, `plan-repository.contract.ts`, `app.int.test.ts`.
- [x] Los reintentos pasajeros de la cola cuentan en una ventana de 75 s. `syncUploads.test.ts`.

Código:

- [x] Tests de cero consejos en `PlanScreen` y `ReviewPlanScreen`, y de dejar de guardar sin red (`PlanScreen.test.tsx`).
- [x] «y» se queda delante de «hi» + vocal («y hielo», «y hiato»). `suggestions.test.ts`.
- [x] El contador de toques sale con 2 si falta el archivo. `e2e/contar-toques.prueba.mjs`.
- [x] `lint-maestro` revisa también `e2e/comun/`. `scripts/lint-maestro.prueba.mjs`.
- [x] Los contadores del perfil: `GET /v1/perfil/{username}` devuelve ahora la página del creador, con los planes, los viajeros y la nota de verdad (tarea 4). `perfil/creator-page.test.ts`, `app.perfil.test.ts`.

### Tarea 2 · Reseñas, nota y creadores ocultos (API)

- [x] Quién reseña (§2.2.1), con la zona horaria del viaje: `comunidad/domain/eligibility.test.ts` (Tokio a las 00:30, «Solo ver» y fichas sin cuenta, «Solo gastos», salir antes o el día de inicio, un viaje que empieza mañana, el autor).
- [x] Crear guarda la copia del viaje y la versión, y publica `ReviewCreated` y `PlanRatingChanged`; una segunda reseña o dos a la vez dan `ALREADY_REVIEWED`; 7 fotos o 1001 caracteres, 400; editar, borrar, ocultas y su marca; «Con fotos»; creadores ocultos; `no_session`; tope de 20 al día: `review-use-cases.test.ts`, `hidden-creators.test.ts`.
- [x] Fotos de reseña: del álbum (copiadas, sin las «Solo tú» ajenas ni vídeos) o subidas sin metadatos, pendientes 24 h; se sirven sin sesión mientras la reseña sea visible: `medios/application/review-media.test.ts`, `app.comunidad.test.ts`.
- [x] Una conexión por petición, foto del álbum copiada, «Solo ver» con 403 y dos `POST` a la vez con una sola fila: `app.int.test.ts` («reviews a plan used in a trip that started today…»). Repositorio contra Postgres: `drizzle-review-repository.int.test.ts`.
- [x] Lo que su autor hace no deshace la moderación: editar solo cambia una reseña que sigue visible (si la ocultaron entre medias, 404 y sigue oculta) y borrar solo borra entera una visible (si no, se vacía con la marca). `review-repository.contract.ts` (memoria e int), `review-use-cases.test.ts` («an edit that races a moderation hide…», «a delete that races…»).
- [x] Dos personas que reseñan el mismo plan a la vez: la última nota publicada cuenta las dos (bloqueo por plan en la transacción). `review-rating-concurrency.int.test.ts`.
- [x] Borrar y volver a escribir no libera sitio en el tope de 20 al día, y `ReviewCreated` (el aviso al creador) sale solo la primera vez que esa persona reseña ese plan. `review-use-cases.test.ts`, `review-repository.contract.ts`.
- [x] Una subida que otra petición ya adjuntó da `REVIEW_MEDIA_MISSING`; el texto se mide sin los espacios de los lados; editar cuenta 5 por minuto, como crear. `review-use-cases.test.ts`, `contracts/src/comunidad.test.ts`, `comunidad/http/routes.test.ts`.

### Tarea 4 · Página del creador y listas públicas (API)

- [x] La página del creador por id (`/v1/creadores/{profileId}`) y por `@usuario` (`/v1/perfil/{username}`): sin «Perfil público», solo por id y sin `@usuario`, ciudad, bio ni listas; sin planes ni perfil público, 404 por las dos; `hiddenByMe` con sesión. `perfil/creator-page.test.ts`, `app.perfil.test.ts`.
- [x] Números contados solo con los planes publicados y visibles: planes, viajeros (suma de `uses`), «Dónde ha estado» (países y pares ciudad-país distintos) y planes con insignia. `planes/application/public-use-cases.test.ts` («creatorStats»).
- [x] Listas `public`: crear o pasar a pública sin «Perfil público» da 409 `PROFILE_NOT_PUBLIC`; `GET /v1/listas/{listId}` sin sesión no enseña los planes retirados ni ocultos, y la portada es la foto del primer plan con foto que sale; apagar el perfil (`perfil.PublicProfileTurnedOff`) las pasa a «Solo yo». `guardados/application/use-cases.test.ts`, `saved-repository.contract.ts` (memoria e int), `perfil/use-cases.test.ts`, `app.perfil.test.ts`.
- [x] Una conexión por petición: la nota tras una reseña, `hiddenByMe`, la lista pública sin el plan retirado y apagar el perfil. `app.int.test.ts` («shows the creator page with the rating after a review…»).

## Pruebas en el móvil

Contra staging, con la API desplegada antes que la app (migración 0028 y el contrato nuevo del borrador).

- [ ] Abrir el mismo borrador en dos móviles, guardar en uno y después en el otro: el segundo enseña el aviso y lo último que se guardó.
- [ ] Un plan publicado con una foto que en el viaje se pasa a otra parada: elegirla también en la parada nueva, enviar y, al aprobar, verla en las dos.
- [ ] Sin el viaje, volver a difuminar una foto que el plan publicó solo difuminada.
- [ ] Elegir una foto de un recuerdo «Solo tú»: candado en el visor, en la hoja de personas y en la tarjeta del paso 4.
- [ ] Un recuerdo en cola que no se pudo subir: «Editar» abre su nota y «Quitar» pregunta.
- [ ] Sin red, en el visor y en los detalles del viaje se lee «Necesita conexión».
- [ ] Vaciar el resumen y quitar la categoría propuesta, salir y volver: siguen vacíos.

## Decisiones de la ejecución

1. **Tarea 1.** Las marcas `summaryTouched` y `categoriesTouched` son columnas de `plan_drafts` (migración 0028, con `false` por defecto) y no van en `details`: una app de antes que no las manda no las borra. La copia del borrador en el móvil solo las lleva cuando son `true`, así las copias de antes siguen cuadrando.
2. **Tarea 1.** `If-Match` lleva el `updatedAt` del borrador (nuevo en la respuesta, opcional en el contrato). Sin cabecera, el guardado sigue como antes. Al recibir 412 la app no reintenta: recarga el borrador, borra la copia del móvil y vuelve a montar la pantalla con lo recargado.
3. **Tarea 1.** El límite por perfil vale también para la ficha de un plan, no solo para la lista. Sin sesión sigue el de IP.
4. **Tarea 1.** La purga de `use_requests` usa la hora del reloj inyectado (ahora − 24 h) y no `now()` de Postgres, para que los tests la controlen; borra de cualquiera, como mucho 100 por reserva.
5. **Tarea 1.** Una foto de la cola falla del todo con 5 fallos pasajeros **y** al menos 75 s desde el primero; reintentar a mano reinicia la cuenta.
6. **Tarea 1.** Editar un recuerdo en cola solo cambia su nota; sus fotos y su parada se cambian quitándolo y volviéndolo a hacer.
7. **Tarea 1.** «Solo tú» confirmado se guarda en el elemento de la selección (`privateConfirmed`, dentro del JSON de `selection`, sin migración). Al marcar una foto «Solo tú» en la parada (tras «Marcarlo») se guarda confirmada; el paso 4 pregunta solo por las del viaje elegidas sin esa marca (borradores de antes de la 6c). Las copias del plan ya se publicaron y no se preguntan.
8. **Tarea 1.** Una foto publicada elegida en dos paradas se resuelve en la API al enviar (una copia por parada de más), no en la app: así vale también para los borradores ya guardados y no hace falta el viaje.
9. **Tarea 1.** Volver a difuminar sin el viaje vale para lo que la versión publicada enseña, tal cual o solo difuminado. En un plan que nunca se publicó, difuminar una foto sigue pidiendo poder leerla en el viaje.

10. **Tarea 2.** La subida de una foto de reseña lleva `image`, `thumb`, `width` y `height` (como la foto difuminada de un plan), además de `id` y `people`: así hay miniatura y medidas sin decodificar el JPEG en el Worker. Sube quien puede reseñar el plan o quien edita su reseña visible.
11. **Tarea 2.** Una foto que falta (borrada del álbum, de un recuerdo «Solo tú» ajeno o una subida caducada) da 409 `REVIEW_MEDIA_MISSING` con `details.mediaIds`, como `PLAN_MEDIA_MISSING` al enviar un plan. Al editar, `{ kind: "upload", mediaId }` con el id de una foto que ya tiene la reseña la conserva.
12. **Tarea 2.** `planVersion` de la reseña es la versión más alta que copiaron las paradas del viaje; si el viaje no tiene paradas del plan, la publicada.
13. **Tarea 2.** Leer las reseñas cuenta 30 por minuto, por perfil con sesión y por IP sin ella, como leer planes. Las fotos de reseña llevan una hora de caché (no un año): si la reseña se oculta, dejan de servirse pronto.
14. **Tarea 2.** Las creaciones se apuntan en `comunidad.review_creations` (migración 0030), que no se purga: de ahí salen el tope diario y si es la primera reseña de esa persona en ese plan, y lo segundo necesita todo el historial. Crece como mucho 20 filas por persona y día.
15. **Tarea 2.** Cada transacción que escribe una reseña empieza con `pg_advisory_xact_lock(hashtext('comunidad.plan'), hashtext(planId))`, como `medios.photos`: las reseñas del mismo plan se escriben de una en una y la nota publicada nunca se queda atrás. La moderación (tarea 5) tendrá que tomarlo también antes de ocultar y recalcular.
16. **Tarea 2.** Cada vez que se adjunta una subida, sus ficheros se copian a una carpeta propia (`reviews/<reviewId>/<mediaId>/<copia>/`) y la fila guarda esas claves; se sirve por la clave de la fila. Así, si dos guardados de la misma reseña llevan la misma subida, el que pierde borra solo sus copias y la foto del que gana sigue.
17. **Tarea 4.** La nota del creador sale de `planes` (`creatorRating`, media ponderada de la copia de la nota de sus planes visibles), no de `comunidad`.
18. **Tarea 4.** Los elementos de `PublicList` llevan un discriminante: `{ type: "plan", plan }` o `{ type: "place", place }` (`PublicPlace` es la copia de `saved_places`). La portada (`PlanMediaRef`) es el `PlanMedia` de la portada del plan con su `planId`, solo si es una foto; `itemCount` de `PublicListSummary` cuenta lo que se ve sin sesión.
19. **Tarea 4.** `GET /v1/listas/{listId}` da 404 también si la dueña ya no tiene «Perfil público» o borró la cuenta, aunque la lista siga `public` (por si se perdiera el evento). Volver a encender el perfil no vuelve a hacer públicas las listas.
20. **Tarea 4.** Las dos rutas de la página del creador y la lista pública cuentan 30 por minuto (por IP sin sesión y por perfil con ella; la lista, por IP), como leer planes y reseñas. `PERFIL_RATE_POLICIES` y `GUARDADOS_RATE_POLICIES` están en `rate-limit-policies.test.ts`.
21. **Tarea 4.** Visibilidad `public` sin migración: `guardados.lists.visibility` es texto y la valida la capa de aplicación.

## Pendiente

- Borrar un plan aún no borra sus reseñas ni sus fotos (spec §6.2.4, «el borrado de un plan»), y ninguna tarea del plan lo recoge. Pasa al borrar la cuenta de su autor (`deleteAccountPlans` borra sus planes publicados). Las reseñas huérfanas no se ven (sin plan, la lista y las fotos dan 404), pero sus filas y sus ficheros quedan. Encaja en la tarea 7 (cuenta borrada).
- Al borrar la cuenta, además de sus reseñas, hay que borrar sus filas de `comunidad.review_creations` (tarea 7).
- `tripsFor` (en `app.ts`) hace 1 + 3N consultas por los viajes de la persona y corre en cada `GET …/resenas` con sesión, también en las páginas siguientes. Se puede preguntar antes a `planes` por los viajes de `plan_uses` de ese plan y no calcular el permiso con cursor.
- Si el proceso se cae entre las copias en R2 de una foto del álbum y la confirmación, quedan ficheros en `reviews/<id>/` sin fila. Haría falta un barrido.
- Volver a difuminar una foto cuyo original se borró del viaje en un plan que nunca se publicó sigue dando 404: ahí la copia difuminada aún no está aprobada y la regla de leer la original en el viaje se mantiene.
- `check:maqueta` no se ha ejecutado en la tarea 1: pide el build web (`pnpm build`) y la máquina va justa de memoria. Los campos nuevos del borrador son opcionales.
