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

### Tarea 5 · Denuncias, moderación y avisos de cambio (API)

- [x] Denunciar: solo con cuenta (401), un motivo de su tipo (400), con una foto su plan (400), solo lo que se ve públicamente (404); repetirla da 200 con la misma; dos a la vez, una sola fila; la 31 del día, 429; 5 por minuto. `contracts/src/denuncias.test.ts`, `comunidad/domain/report.test.ts`, `report-use-cases.test.ts`, `report-repository.contract.ts` (memoria e int), `app.moderacion.test.ts`.
- [x] La bandeja agrupa por cosa (`<tipo>:<id>`), de lo más denunciado a lo menos y luego lo más antiguo, con cursor; nunca lleva quién denunció (se comprueba en el JSON); quien no es revisora recibe 404. `moderation-use-cases.test.ts`, `app.moderacion.test.ts`, `app.int.test.ts`.
- [x] Ocultar una reseña (con el plan reservado, la nota recalculada y `PlanRatingChanged`), un plan (`removePlan`), una foto (`removePlanMedia`) o una lista (`hideList`), con una norma; avisa al autor (`ContentModerated`) y una vez a todas las personas que denunciaron (`ReportResolved`). Descartar solo avisa a quienes denunciaron. Quitar la insignia, solo en un plan. `moderation-use-cases.test.ts`, `app.moderacion.test.ts`.
- [x] Un plan retirado desde la bandeja sale de `GET /v1/planes` y «Mostrar» da 409; Mis planes no lleva a quien denunció. `app.moderacion.test.ts`, `app.int.test.ts` («reports, moderates from the queue…»).
- [x] Avisar de un cambio: solo quien puede reseñar el plan (también si ya lo reseñó), 403 al resto; parada desconocida, 404; avisa al creador (`StopNoticeCreated`); 30 al día. `stop-notice-use-cases.test.ts`, `app.moderacion.test.ts`, `app.int.test.ts`.
- [x] Listas: una de grupo no pasa a pública (400); una retirada por la moderación queda en «Solo yo» con `moderated_at` y su dueña no la vuelve a hacer pública (409); un lugar cuyo plan ya no se ve sale con `planId` y `planTitle` a `null`. `guardados/application/use-cases.test.ts`, `saved-repository.contract.ts`, `app.moderacion.test.ts`.

### Tarea 7 · Cuenta borrada, descarga de datos y fotos en planes de otros (API)

- [x] Borrar la cuenta borra sus reseñas con sus fotos (R2 incluido) y recalcula la nota de cada plan tocado (`PlanRatingChanged`): un plan con 2 reseñas se queda con 1. Una reseña oculta se borra sin evento. Borra también sus denuncias, sus avisos de cambio, sus `review_creations`, sus `review_prompts`, sus fotos de reseña subidas sin usar y los creadores ocultos en los dos sentidos. Si falla una reseña, sigue con las demás y relanza el primer error. `comunidad/application/account.test.ts`, `review-repository.contract.ts` y `report-repository.contract.ts` (memoria e int), `app.cuenta.test.ts`, `app.int.test.ts`.
- [x] «Descargar mis datos» lleva `comunidad`: sus reseñas, sus denuncias (motivo, cosa, estado y fecha) y los creadores que ocultó, sin ids de otras personas. `account.test.ts`, `perfil/account-use-cases.test.ts`, `contracts/src/perfil.test.ts`, `app.cuenta.test.ts`, `app.int.test.ts`.
- [x] Sus fotos copiadas en planes de otras personas salen de todas sus versiones (filas y ficheros en R2); el plan sigue publicado y su autora recibe `media_removed_account_deleted` con `count`. `planes` pide los ids a `medios` (`UploadedMedia.idsOf`) antes de que `grupo` borre los viajes sin dueña y `medios` olvide quién subió cada foto: el suscriptor va antes que todas las rutas en `app.ts`. `planes/infrastructure/cleanup.test.ts`, `medios/application/cleanup.test.ts`, `notificaciones/http/routes.test.ts`, `app.cuenta.test.ts` (con la suscripción movida tras `grupo` o tras `medios`, falla), `app.int.test.ts`.
- [x] Borrar un plan (su autora lo borra sin publicar o se borra con su cuenta) publica `planes.PlanDeleted` y `comunidad` borra sus reseñas, sus fotos (R2 incluido) y sus `review_prompts`. `draft-use-cases.test.ts`, `cleanup.test.ts`, `account.test.ts`, `app.cuenta.test.ts`.
- [x] Denuncias: el índice único es parcial (`WHERE status = 'open'`, migración 0035). Repetirla con una abierta da 200 con la misma; una vez decidida, se puede volver a denunciar. `report-repository.contract.ts`, `report-use-cases.test.ts`, `app.int.test.ts`.
- [x] Moderar reclama antes las denuncias abiertas (`UPDATE … WHERE status = 'open' RETURNING`) y luego actúa. Si la acción falla, las reabre y relanza el error. Si no reclama ninguna, da 404. De dos decisiones a la vez, solo una actúa y avisa. Ocultar una reseña que ya no está visible cierra las denuncias sin `ContentModerated`. `moderation-use-cases.test.ts`, `report-repository.contract.ts`.
- [x] Un guardado de la dueña que llega después de la retirada no vuelve a hacer pública la lista: el `UPDATE` lleva `moderated_at IS NULL` si la deja pública y da 409. `saved-repository.contract.ts`, `guardados/application/use-cases.test.ts`.
- [x] Revisión de la tarea 7. Las copias de sus fotos del álbum en reseñas de otras personas salen (fila y R2; 404), la reseña sigue con las demás y no se avisa a su autora. `review_media.source_media_id` se rellena al copiar del viaje (migración 0036). `account.test.ts`, `review-repository.contract.ts`, `review-use-cases.test.ts`, `app.cuenta.test.ts` (falla con la suscripción tras `medios`), `app.int.test.ts`.
- [x] Revisión de la tarea 7. Cada paso de la limpieza de cuenta en `comunidad` va por su cuenta y sale el primer error. Si reabrir las denuncias falla, se registra y sale el error de la acción. `PlanDeleted` se publica nada más borrar las filas del plan, antes que los ficheros. La descarga lleva los avisos de cambio. `account.test.ts`, `moderation-use-cases.test.ts`, `planes/infrastructure/cleanup.test.ts`, `report-repository.contract.ts`.

### Tarea 9 · Reseñas y valorar (app, bocetos 37 y 33)

- [x] La ficha enseña bajo el título la nota compacta («4,7 · 3 reseñas»), que abre Reseñas, y al final el bloque «Reseñas» con las 2 más recientes, «Ver las N reseñas» y «Escribir reseña» o «Editar tu reseña»; con `not_traveled` o `not_started`, «Solo pueden reseñar quienes viajaron con este plan» y sin botón. `planes/PlanScreen.test.tsx`.
- [x] Reseñas: resumen con barras, «Todas» y «Con fotos» (`filter=photos`), lista por páginas, botón fijo con la misma regla, menú de cada reseña (ajena: «Denunciar reseña» y «Dejar de ver a <nombre>»; propia: «Editar» y «Borrar» con confirmación, que vuelve a pedir la lista). Sin cuenta, escribir y el menú llevan a `necesitas-cuenta`. `comunidad/ReviewsScreen.test.tsx`, `ReviewCard.test.tsx`.
- [x] Valorar: «Publicar reseña» apagado sin estrellas con su motivo; una foto sin responder «¿Sale alguien?» no se sube ni cuenta en las 6; publicar manda `tripId`, estrellas, etiquetas, texto y `media` en orden y vuelve a la ficha con un aviso; salir con cambios pregunta; editar usa `PATCH` y conserva sus fotos. `comunidad/RateScreen.test.tsx`.
- [x] Difuminar una foto de la reseña (`valorar-difuminar`): la copia se sube con `people: "blurred"` y solo entonces entra; volver la deja fuera. Las de la galería se difuminan desde el fichero ya preparado sin metadatos (`loadBlurSource` copia los `file:` en vez de bajarlos). `comunidad/RateBlurScreen.test.tsx`, `medios/blur.test.ts`.
- [x] Al editar, el paso de difuminar lleva la reseña (`valorar-difuminar?foto=…&resena=…`) y vuelve a ella sin perder lo editado. `REVIEW_MEDIA_MISSING` marca las fotos de `details.mediaIds` (la de la galería sin difuminar se vuelve a subir con otro id); el tope de reseñas (también al subir una foto) se dice sin prometer cuándo; de la galería no entra más de lo que cabe y se avisa de lo que queda fuera. `comunidad/RateScreen.test.tsx`, `RateBlurScreen.test.tsx`.
- [x] El visor del plan abre las fotos de una reseña (`/planes/<id>/foto/<mediaId>?resena=<id>`). `planes/PlanViewerScreen.test.tsx`.

### Tarea 10 · Nota, «Plan probado» y «Mejor valorados» (app, bocetos 5, 34, 36, 138 y 105)

- [x] Las tarjetas (Descubrir, Buscar y Guardados) pintan la nota («4,9») desde la primera reseña, la etiqueta «Plan probado», que abre `plan-probado`, y el autor con página es pulsable (`/perfil/<usuario>` o `/creadores/<id>`). Ningún botón va dentro de otro. `planes/PlanCard.test.tsx`.
- [x] La ficha pinta «Plan probado» junto al autor. `planes/PlanScreen.test.tsx`.
- [x] Descubrir y Buscar: «Recomendados» y «Mejor valorados» (`order=best_rated`; en Descubrir ordena las filas y la categoría, no los destacados). Filtros gana «Confianza» con «Solo Plan probado» (`verified=true`) y «Valoración de 4,5 o más» (`minRating=4.5`); en Buscar salen como fichas que se quitan. Sin «Encaja con mis fechas». `DiscoverScreen.test.tsx`, `SearchScreen.test.tsx`, `FiltersScreen.test.tsx`, `searchParams.test.ts`.
- [x] Publicar 2: «Solicitar la insignia "Plan probado"» con «Qué significa «Plan probado»», guardada en `badgeRequested` (autoguardado y «Continuar»; quitarla también se manda). Publicar 4 lo recuerda en el resumen. `publish/DetailsScreen.test.tsx`, `publish/ReviewScreen.test.tsx`.
- [x] Revisión con la insignia pedida: resumen, tabla por parada y por día, «Conceder» / «No conceder» con motivo obligatorio; «Aprobar» apagado con su motivo hasta decidirla; manda `badge.grant` y `badge.reason`. `review/ReviewPlanScreen.test.tsx`; la maqueta exige la decisión como la API (`maqueta/server.test.ts`).
- [x] Con la insignia ya concedida y sin pedirla en esta versión, la revisión ofrece «Mantener la insignia» (de partida, sin `badge`) o «Quitar la insignia», con motivo (`badge.grant: false`); la maqueta la conserva o la quita como la API. `review/ReviewPlanScreen.test.tsx`, `maqueta/server.test.ts`.
- [x] «Qué significa "Plan probado"» (boceto 34), con «avisamos al creador» en el punto 3. `comunidad/VerifiedScreen.test.tsx`.

### Tarea 11 · Perfil del creador, creadores ocultos y listas públicas (app, bocetos 29, 122 y 140)

- [x] Página del creador (boceto 29) en `creadores/[profileId]` y `perfil/[username]`, la misma pantalla: inicial, nombre, `@usuario` y ciudad solo si vienen, bio, «planes», «viajeros» y «valoración» (solo con alguna reseña), «Plan probado. Ubicaciones verificadas con las fotos de sus N viajes.», «Dónde ha estado: N países · M ciudades», «Planes de <nombre>» y sus listas públicas. Sin «Seguir». `comunidad/CreatorScreen.test.tsx`.
- [x] El menú de la página: «Dejar de ver sus planes» / «Volver a ver sus planes» (PUT y DELETE `/v1/creadores-ocultos/{id}`, vuelven a pedir Descubrir y Buscar); sin cuenta lleva a «Crea tu cuenta»; en mi propia página no sale; el botón redondo dice si está abierto (`expanded`). `comunidad/CreatorScreen.test.tsx`, `ui/CircleIconButton.test.tsx`.
- [x] Ajustes › Privacidad › «Creadores ocultos» (`ajustes/creadores-ocultos`) con «Volver a ver». `comunidad/HiddenCreatorsScreen.test.tsx`, `perfil/AccountSettings.test.tsx`.
- [x] El autor de la ficha lleva a `/perfil/<usuario>` o a `/creadores/<id>`; los planes de la app, a ninguna. `planes/PlanScreen.test.tsx`.
- [x] Las rutas resuelven y `/perfil` sigue siendo la pestaña Perfil con `perfil/[username]` al lado. `navigation/creatorRoutes.test.tsx`.
- [x] Nueva lista y «Editar lista» (`guardados/listas/[listId]/editar`): «Pública en mi perfil · Cualquiera puede verla»; con el perfil privado, «Tu perfil pasará a ser público»: «Sí» enciende el perfil (`PATCH /v1/perfil/yo`) y después guarda la lista; «No» la deja en «Solo yo». Una lista de grupo no ofrece pasar a pública, ni una que retiró la moderación (`moderated` en `SavedList`): dice «Esta lista se retiró por moderación y no puede ser pública», y un 409 que no es `PROFILE_NOT_PUBLIC` dice lo mismo. Sin saber aún si el perfil es público no se pregunta: se guarda y se pregunta si la API da `PROFILE_NOT_PUBLIC`. `guardados/NewListScreen.test.tsx`, `guardados/application/use-cases.test.ts`, `contracts/guardados.test.ts`, `maqueta/server.test.ts`.
- [x] Lista pública (`listas/[listId]`), sin cuenta: nombre, portada, la dueña (lleva a su página) y los planes y lugares; a la dueña le sale «Editar»; si falla la carga, «Reintentar» y «Volver». `guardados/PublicListScreen.test.tsx`.
- [x] Una lista pública dice «Pública» (no «Solo yo») en su pantalla y en la pestaña Listas. `guardados/ListScreen.test.tsx`, `guardados/SavedScreen.test.tsx`.
- [x] `comparar PerfilPublico` (nuevo en `comparar.json`) y `comparar nueva-lista` (el id que ya tenía el boceto NuevaLista): «boceto ok, app ok».

### Tarea 12 · Denunciar, avisar de un cambio y bandeja de moderación (app, bocetos 61 y 62)

- [x] Denunciar (`planes/[planId]/denunciar?target=plan|plan_media|review&id=` y `listas/[listId]/denunciar`): el título según la cosa, la línea con la cosa y su autor, los motivos de su tipo como opciones de radio, «Cuéntanos más (opcional)» con 500 caracteres, el texto del spec y «Enviar denuncia», apagado sin motivo. Salir con algo elegido o escrito pregunta antes. Sin cuenta lleva a «Crea tu cuenta». `comunidad/ReportScreen.test.tsx`.
- [x] Denuncia enviada (en el sitio de Denunciar): «Dejar de ver planes de <nombre>» (o «las reseñas de <nombre>»), que oculta al autor y sigue en pie aunque su reseña deje de verse; «Volver al plan» (o «a la lista») e «Ir al inicio». `comunidad/ReportSentScreen.test.tsx`.
- [x] «Denunciar este plan» al final de la ficha, «Denunciar foto» en el visor de las fotos del plan y «Denunciar lista» en el menú de una lista pública; nunca en lo mío; sin cuenta, a «Crea tu cuenta». `planes/PlanScreen.test.tsx`, `planes/PlanViewerScreen.test.tsx`, `guardados/PublicListScreen.test.tsx`.
- [x] «Avisar de un cambio» en la tarjeta de una parada, solo si la ficha dice que viajé con el plan (`permission.trip`, o `reason: "already"` si ya reseñé): «Ha cerrado», «Ha cambiado el horario», «Ha cambiado el precio» y «Otro», con texto opcional. `comunidad/StopNoticeSheet.test.tsx`, `planes/StopCardScreen.test.tsx`.
- [x] Bandeja (`revision/denuncias`, solo revisoras; la entrada «Revisar denuncias» va en Perfil junto a «Revisar planes»): vista previa, número de denuncias y motivos, «Ver más» con el cursor; el detalle (`revision/denuncias/<tipo>:<id>`) con los textos, «Ver en su sitio», «Ocultar» (apagado sin norma), «Descartar» y, en planes con la insignia, «Quitar la insignia» (también con norma, Ruling 9). Nunca quién denunció. `comunidad/moderation/*.test.tsx`, `perfil/MyProfileScreen.test.tsx`.
- [x] Avisos: textos del spec con su detalle y su destino (`review_prompt` → Valorar, `review_created` → Reseñas, `content_moderated` → normas, `badge_*` → Mis planes, `stop_notice` → la parada, `media_removed_account_deleted` → el plan, `report_resolved` → ninguno). `notificaciones/NotificationsScreen.test.tsx`.
- [x] `comparar Denunciar` y `comparar DenunciaEnviada` (nuevos en `comparar.json`, con el plan de Roma de Lucía).

## Pruebas en el móvil

Contra staging, con la API desplegada antes que la app (migración 0028 y el contrato nuevo del borrador).

- [ ] Abrir el mismo borrador en dos móviles, guardar en uno y después en el otro: el segundo enseña el aviso y lo último que se guardó.
- [ ] Un plan publicado con una foto que en el viaje se pasa a otra parada: elegirla también en la parada nueva, enviar y, al aprobar, verla en las dos.
- [ ] Sin el viaje, volver a difuminar una foto que el plan publicó solo difuminada.
- [ ] Elegir una foto de un recuerdo «Solo tú»: candado en el visor, en la hoja de personas y en la tarjeta del paso 4.
- [ ] Un recuerdo en cola que no se pudo subir: «Editar» abre su nota y «Quitar» pregunta.
- [ ] Sin red, en el visor y en los detalles del viaje se lee «Necesita conexión».
- [ ] Vaciar el resumen y quitar la categoría propuesta, salir y volver: siguen vacíos.
- [ ] Valorar con una foto de la galería con personas: difuminarla, publicar y verla difuminada en Reseñas y en el visor.
- [ ] Valorar con dos fotos del álbum que haya que difuminar: al acabar la primera se pasa a la segunda; el «atrás» de Android en la segunda la deja fuera.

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
22. **Tarea 5.** Las normas (motivo de «Ocultar») son las claves de `planes.mine.rules.items` de `es.json`: `COMMUNITY_RULES = ["own", "photos", "prices", "personal", "affiliate"]` en los contratos, con su copia en `comunidad/domain/report.ts`.
23. **Tarea 5.** Solo se denuncia lo que se ve públicamente (plan publicado y visible, foto que enseña su versión publicada, reseña visible de un plan visible, lista `public`): lo demás, 404. ~~Una denuncia repetida devuelve la que ya hay también si ya se decidió: una por persona y cosa, para siempre.~~ Cambiado en la tarea 7: una abierta por persona y cosa; repetirla con una abierta devuelve la misma (200) y, decidida, se puede denunciar otra vez.
24. **Tarea 5.** La vista previa de la bandeja sale solo de la cosa: el título del plan, los 140 primeros caracteres de la reseña (o «Reseña de <plan>» sin texto), el nombre de la lista o «Foto de <plan>». La bandeja va de 20 en 20, con un cursor sobre `(count, firstAt, <tipo>:<id>)`; responde `{ items, nextCursor }`.
25. **Tarea 5.** Decidir sobre una cosa sin denuncias abiertas da 404; quitar la insignia a un plan que no la tiene, 409 `INVALID_REQUEST`. ~~Primero se actúa sobre la cosa (en su módulo, fuera de cualquier transacción de `comunidad`) y después se cierran sus denuncias con un solo `UPDATE … WHERE status = 'open'`: si dos revisoras deciden a la vez, solo una manda los avisos.~~ Cambiado en la tarea 7: primero se reclaman las denuncias abiertas con ese `UPDATE … RETURNING` y luego se actúa; si la acción falla, se reabren. De dos decisiones a la vez, la que no reclama nada da 404 y no toca la cosa.
26. **Tarea 5.** Una lista retirada por la moderación se queda en «Solo yo» y, al intentar volver a hacerla pública, da 409 con el código `INVALID_REQUEST` (no hay uno más preciso y no se ha añadido otro). Una de grupo que intenta pasar a pública da 400 `INVALID_REQUEST`; crear una lista directamente pública sigue valiendo.
27. **Tarea 5.** «Avisar de un cambio» responde 403 `FORBIDDEN` (no `REVIEW_NOT_ALLOWED`, que habla de reseñar). La parada se busca en la versión publicada por su id o por su linaje. El texto va hasta 500 caracteres, como la denuncia.
28. **Tarea 9.** Las fotos de la reseña que se escribe viven en memoria fuera de las pantallas (`comunidad/reviewDraft.ts`), porque las comparten Valorar y el paso de difuminar. Las del álbum se mandan como `kind: "trip"`; las de la galería se preparan sin metadatos al elegirlas y se suben al publicar (con su id, así reintentar no duplica); las difuminadas se suben al acabar de difuminar.
29. **Tarea 9.** `planes` no importa `comunidad` (sería un ciclo): la nota y el bloque de reseñas de la ficha, y las fotos de una reseña en el visor, se los pasa la ruta, como el guardar de `guardados`.
30. **Tarea 9.** `necesitas-cuenta` gana las acciones `valorar` (al entrar vuelve a Reseñas), `denunciar` y `ocultar` (no vuelven a su acción: se vuelve a pedir).
31. **Tarea 9 (revisión).** Una foto que la API ya no tiene se marca en Valorar y no se vuelve a mandar hasta quitarla. La única que se rehace sola es la de la galería sin difuminar: se sube otra vez con un id nuevo, porque repetir el de antes devolvería la misma subida caducada. La difuminada no se rehace: el original de la galería no se sube nunca.

32. **Tarea 10.** `VerifiedTag` y `formatRating` pasan de `comunidad` a `src/ui`: los pintan las tarjetas y la ficha de `planes`, que no puede importar `comunidad`. `comunidad` los sigue exportando.
33. **Tarea 10.** El orden de siempre se llama «Recomendados» (relevancia con texto, usos sin él) y va junto a «Mejor valorados». En Descubrir, que el boceto no lo trae, va bajo las fichas de categoría; en Buscar, a la derecha del número de planes, como en el boceto.
34. **Tarea 10.** Enlace: `?probado=si`, `?valoracion=4.5` y `?orden=mejor-valorados` abren Buscar y Filtros con ellos.
35. **Tarea 10 (revisión).** `updateOf` manda `badgeRequested` siempre que se sepa, también `false`: un guardado hecho mientras vuela el que la quita no la trae de vuelta. Una copia local de antes de la insignia (sin la clave) sigue casando si el servidor la tiene sin pedir (`basesOf`).
36. **Tarea 10 (revisión).** En la tarjeta, el título, la portada y «· 4,9 · 126 viajeros» no se leen: ya van en su nombre, que gana los viajeros.
37. **Tarea 11.** El diálogo «Tu perfil pasará a ser público» sale al pulsar «Crear lista» (o «Guardar cambios»), no al elegir la opción: «Sí» enciende el perfil y guarda; «No» vuelve a «Solo yo» sin guardar. Si la API responde 409 `PROFILE_NOT_PUBLIC` (el perfil se apagó en otro sitio), se vuelve a preguntar.
38. **Tarea 11.** La línea de la insignia sigue al boceto: «**Plan probado.** Ubicaciones verificadas con las fotos de sus N viajes.» (con un viaje, «de su viaje»).
39. **Tarea 11.** En la página del creador, el botón «Compartir» del boceto pasa a ser el menú («Más opciones»), y el mapa de «Dónde ha estado» no se pinta: la API da los números, no los sitios. Las listas públicas van como portadas de 64 con su nombre, dos por fila.
40. **Tarea 11.** «Editar» de una lista (en su pantalla y en la lista pública, solo para quien la creó) abre el mismo formulario de Nueva lista con el nombre y quién la ve. Una lista pública suma en su pantalla «Ver cómo la ven», que abre `listas/<id>`.

41. **Tarea 12.** Las listas se denuncian desde su propia ruta (`listas/[listId]/denunciar` y `denuncia-enviada`): no tienen plan para `planes/[planId]/…`. La de planes acepta también `target=list`, sin plan.
42. **Tarea 12.** «Avisar de un cambio» sale también a quien ya reseñó (`permission.reason === "already"`): la API solo da `permission.trip` a quien aún puede reseñar. Si el aviso da 403, la hoja lo dice.
43. **Tarea 12.** En el visor de las fotos de una reseña no sale «Denunciar foto»: la reseña, con sus fotos, se denuncia desde su menú (spec §2.5.1). En el de las fotos del plan, sí (`plan_media`).
44. **Tarea 12.** La norma de «Ocultar» y de «Quitar la insignia» se elige en el detalle de la bandeja con el texto de las normas (boceto 63); el aviso al autor la dice corta («por usar fotos que no son tuyas»), con `comunidad.rules.*`.

## Pendiente

- ~~Borrar un plan aún no borra sus reseñas ni sus fotos (spec §6.2.4, «el borrado de un plan»), y ninguna tarea del plan lo recoge. Pasa al borrar la cuenta de su autor (`deleteAccountPlans` borra sus planes publicados). Las reseñas huérfanas no se ven (sin plan, la lista y las fotos dan 404), pero sus filas y sus ficheros quedan. Encaja en la tarea 7 (cuenta borrada).~~ Resuelto en la tarea 7 con `planes.PlanDeleted`.
- ~~Al borrar la cuenta, además de sus reseñas, hay que borrar sus filas de `comunidad.review_creations` (tarea 7).~~ Resuelto en la tarea 7.
- `tripsFor` (en `app.ts`) hace 1 + 3N consultas por los viajes de la persona y corre en cada `GET …/resenas` con sesión, también en las páginas siguientes. Se puede preguntar antes a `planes` por los viajes de `plan_uses` de ese plan y no calcular el permiso con cursor.
- Si el proceso se cae entre las copias en R2 de una foto del álbum y la confirmación, quedan ficheros en `reviews/<id>/` sin fila. Haría falta un barrido.
- Volver a difuminar una foto cuyo original se borró del viaje en un plan que nunca se publicó sigue dando 404: ahí la copia difuminada aún no está aprobada y la regla de leer la original en el viaje se mantiene.
- ~~`check:maqueta` no se ha ejecutado en la tarea 1: pide el build web (`pnpm build`) y la máquina va justa de memoria. Los campos nuevos del borrador son opcionales.~~ Resuelto en la tarea 8: `pnpm --filter @app/mobile build` y `check:maqueta` pasan.
- ~~Quitar la insignia desde la bandeja no avisa al creador.~~ Resuelto en la tarea 6: `revoke_badge` pide una norma y publica `ContentModerated` con `targetType: "badge"`.
- ~~Si «Ocultar» y «Descartar» llegan a la vez sobre la misma cosa y gana «Descartar» al cerrar, la cosa queda oculta con sus denuncias como descartadas y sin aviso al autor. Con dos revisoras es muy improbable.~~ Resuelto en la tarea 7: se reclaman las denuncias antes de actuar.
- ~~Al borrar la cuenta hay que borrar sus denuncias y sus avisos de cambio (`comunidad.reports`, `comunidad.stop_notices`) e incluirlos en «Descargar mis datos» (tarea 7).~~ Resuelto en la tarea 7 (los avisos de cambio también van en la descarga).
- ~~Al borrar la cuenta hay que borrar sus filas de `comunidad.review_prompts` (tarea 7, con el resto de `comunidad`).~~ Resuelto en la tarea 7.
- ~~Las fotos de una cuenta borrada copiadas desde su álbum a reseñas de otras personas (`copyFromTrip`, `reviews/<id>/…`) no se quitan: la tarea solo pide las de planes. Haría falta un `sourceMediaId` en `review_media` o guardar quién subió la original.~~ Resuelto en la revisión de la tarea 7: `review_media.source_media_id` (migración 0036) y `registerComunidadAccountMedia`, suscrito antes que `grupo` y `medios`.
- Si se borra un plan, o algo que se va con una cuenta borrada (sus planes, reseñas o listas), con denuncias abiertas, esas denuncias quedan en la bandeja hasta que una revisora las descarta (la vista previa no encuentra la cosa). Se podrían cerrar en el handler de `PlanDeleted`.
- Si «Ocultar» se guarda en el módulo dueño y después falla algo (la nota o el reindexado de las fotos del plan), las denuncias se reabren. Al repetir, una reseña ya oculta cierra sin `ContentModerated` (su autora no recibe «Hemos retirado») y una foto de plan ya quitada da 404, así que solo queda «Descartar». Es poco probable; haría falta que repetir fuera idempotente.
- Si la acción de moderar falla y, mientras, la misma persona volvió a denunciar la cosa, al reabrir se borra la denuncia reclamada (ya hay una abierta suya): se pierde su texto anterior, se conserva la nueva.
- `deleteAccountCommunity` borra las reseñas de una en una (una transacción por plan, por el bloqueo de la nota). Con muchas reseñas, el borrado de la cuenta tarda más; los eventos van en el mismo proceso.
- El handler `scheduled` no inicializa Sentry (lo hace `withSentryRequest`, que es por petición): sus errores quedan en los logs de Workers. Haría falta envolverlo con el SDK de Sentry para el cron.
- «¿Qué tal fue?» (`EndedPlanTrips` en `app.ts`) hace 1 + 2N consultas por los viajes que acabaron en los últimos 8 días, cada hora; y por cada miembro que puede reseñar y aún no recibió el aviso, 2 más. Va bien con pocos viajes; si crece, haría falta pedir los `plan_uses` y los participantes en lote.
- `check:maqueta` no se ha ejecutado en la tarea 6 (pide el build web y la máquina va justa de memoria). Los avisos de ejemplo solo ganan `planId: null` y `kind`/`stopId` a null.
- La maqueta (tarea 8) no sirve las imágenes de las fotos de reseñas (`GET /v1/resenas/{id}/fotos/{mediaId}/{variant}`): como el resto de imágenes de la maqueta, se verán vacías. Tampoco comprueba `If-Match` del borrador (no recibe cabeceras), así que el 412 solo se prueba con la API.
- En la maqueta, «Ocultar» una foto de un plan desde la bandeja cierra la denuncia pero no quita la foto del plan.
- Al editar una reseña solo se añaden fotos de la galería: la lista no dice con qué viaje se escribió, y las del álbum tienen que ser de ese viaje (`kind: "trip"`).
- Reseñas: «Más recientes» del boceto es el único orden y sale como texto, no como ficha (una ficha que no hace nada parecería tocable).
- El campo «Tu opinión» de Valorar es el `TextField` multilínea de `@app/ui`, algo más alto que las 3 líneas del boceto; «Añadir fotos» queda bajo el pliegue en 390×844.
- La comparación con el boceto Resenas usa Lisboa (la única con reseñas en la maqueta), que es de Marta: no tiene el botón fijo «Escribir reseña».
- ~~Revisión: si el plan ya tiene la insignia y la versión nueva no la pide, la app no ofrece quitarla al aprobar (la API lo admite con `badge.grant: false`). Se puede quitar desde la bandeja de moderación (`revoke_badge`).~~ Resuelto en la revisión de la tarea 10: «Mantener la insignia» (de partida) o «Quitar la insignia», con motivo.
- ~~El autor de la ficha aún no es pulsable y `perfil/<usuario>` y `creadores/<id>` no existen todavía: los hace la tarea 11 (`creatorHref` de `planes` ya elige la ruta).~~ Resuelto en la tarea 11.
- ~~Apagar «Perfil público» en Privacidad no vuelve a pedir la pestaña Listas: las listas públicas, que la API pasa a «Solo yo», siguen diciendo «Pública» hasta refrescar. `perfil` no puede importar `guardados` (ciclo: `guardados` usa `useSaveProfile`).~~ Resuelto en la revisión de la tarea 11: Privacidad vuelve a pedir `["guardados", dueño]` y `["comunidad", dueño]` por prefijo literal, sin importar esas features.
- El autor de una reseña aún no lleva a su página (spec §2.3.4): la tarea 11 solo pedía la ficha.
- En la comparación con el boceto Descubrir (Chrome a 390 de la maqueta web), la ficha destacada y las de las filas parecen más anchas que la pantalla y se cortan a la derecha. La tarea 10 no toca ese cálculo del ancho (`DiscoverScreen`, `onLayout`); falta mirarlo en un móvil.
- Tarea 12: la maqueta no trae avisos de ejemplo de los tipos de comunidad (solo los del grupo), para no cambiar la comparación del boceto 39 ni sumar literales a `check:maqueta`; se prueban en `NotificationsScreen.test.tsx`.
- Tarea 12: el detalle de la bandeja busca la cosa en las páginas ya pedidas y pide las siguientes; con muchas páginas tarda. No hay ruta de una sola cosa.
