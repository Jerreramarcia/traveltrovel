# Fase 5 · Cartera, fotos y sin conexión: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md`, §7). Cada fila lleva su evidencia: un fichero de test o «prueba en el móvil». Los OK de las pruebas en el dispositivo los anota el usuario. Donde falta la prueba en el móvil, el criterio sigue en «pendiente».

Esta fase hace que un viaje en curso o próximo se vea entero sin red, con gastos y pagos editables sin red que se sincronizan al volver. Añade la pestaña Cartera (reservas con ficheros y QR, compartidas o privadas), el álbum de fotos del viaje, el puerto `FileStorage` con R2 y los módulos `cartera` y `medios` en la API. Mueve el cálculo de gastos y saldos a `@app/shared`.

## Criterios del spec (§7)

| # | Criterio | Estado | Evidencia | OK del usuario |
| --- | --- | --- | --- | --- |
| 1 | Orden: los pendientes de §2.1 resueltos con su test; el CI sigue en verde y `main-protegida` exige lo mismo | Hecho en código; el CI de la PR, pendiente | Frankfurter: `apps/api/src/modules/gastos/infrastructure/frankfurter-exchange-rates.test.ts` y `apps/api/src/modules/gastos/application/trip-rates.test.ts`. `receipt_reads` al borrar la cuenta: `apps/api/src/modules/gastos/http/routes.test.ts` y `apps/api/src/modules/gastos/infrastructure/drizzle-expense-repository.int.test.ts`. `parseAmount` («0.500» en JPY y «007»): `packages/shared/src/money.test.ts`. Acción compuesta de setup: `.github/actions/setup/action.yml` usada desde `.github/workflows/ci.yml`; se validó en local (Ruling 4), la prueba real es el CI de la PR | |
| 2 | La barra del viaje tiene Plan · Hoy · Cartera · Gastos, y «atrás» desde cualquiera vuelve a Mis viajes | Hecho en código; prueba en el móvil, pendiente | `apps/mobile/src/navigation/trip-tabs.test.tsx`; flujo `apps/mobile/e2e/viajes.yaml` (sin ejecutar) | |
| 3 | Una reserva con foto de un QR se crea, el QR se ve nítido a pantalla completa con el brillo subido, y una reserva «Solo para mí» no la ve ni la descarga otra persona del viaje (404) | Pendiente (el QR y el brillo, en el móvil) | Permisos y 404: `apps/api/src/modules/cartera/application/booking-use-cases.test.ts`, `apps/api/src/modules/cartera/application/booking-files.test.ts`, `apps/api/src/modules/cartera/http/routes.test.ts` y `apps/api/src/app.int.test.ts` (API compuesta). App: `apps/mobile/src/features/cartera/BookingFormScreen.test.tsx`, `BookingCodeScreen.test.tsx`, `readCode.test.ts` y `WalletCacheReset.test.tsx`. Prueba en el móvil: leer el QR de una foto, verlo a pantalla completa y comprobar el brillo | |
| 4 | Las reservas del día salen en Hoy | Hecho en código; prueba en el móvil, pendiente | `apps/mobile/src/features/cartera/TodayBookings.test.tsx` y `apps/mobile/src/features/cartera/bookingsOnDay.test.ts` | |
| 5 | Se suben fotos de la galería y quedan colocadas por día y parada según su fecha y ubicación; las demás, en «Sin ubicación»; ninguna foto subida conserva coordenadas en sus metadatos | Pendiente (subida real y EXIF, en el móvil) | API: `apps/api/src/modules/medios/application/photo-use-cases.test.ts`, `apps/api/src/modules/medios/http/routes.test.ts`, `apps/api/src/platform/upload.test.ts` y `apps/api/src/app.int.test.ts` (foto con Exif: 422 y nada guardado). App: `apps/mobile/src/features/medios/placePhoto.test.ts`, `preparePhoto.test.ts`, `exif.test.ts`, `upload.test.ts`, `album.test.ts` y `PickPhotosScreen.test.tsx`. Prueba en el móvil: subida con coordenadas y comprobar en R2 que no queda EXIF | |
| 6 | El visor muestra la foto con día, parada y autor; quien la subió y el organizador pueden borrarla | Hecho en código; prueba en el móvil, pendiente | `apps/mobile/src/features/medios/PhotoViewerScreen.test.tsx`; permisos de borrado en `apps/api/src/modules/medios/application/photo-use-cases.test.ts` | |
| 7 | Con el móvil en modo avión y la app cerrada y vuelta a abrir, un viaje en curso enseña Plan, Hoy, Cartera (con los ficheros y el QR), Gastos y Saldos | Pendiente (en el móvil) | `apps/mobile/src/features/sinconexion/OfflineProvider.test.tsx`, `prefetch.test.ts`, `fileCache.test.ts`, `OfflineParts.test.tsx` y `apps/mobile/src/navigation/offline.test.tsx`. Prueba en el móvil: modo avión con la app cerrada | |
| 8 | Sin red se crea, edita y borra un gasto y se registra un pago; los saldos salen como provisionales; al volver la red todo se envía una sola vez | Hecho en código; prueba en el móvil, pendiente | `apps/mobile/src/features/gastos/offline/outbox.test.ts`, `applyPending.test.ts`, `syncOutbox.test.ts` y `ExpensesOutboxSync.test.tsx`; el envío único (mismo `id`, mismo cuerpo) en `apps/api/src/app.int.test.ts` | |
| 9 | Las situaciones de la tabla de §2.5 se comportan como dice, probadas con tests de la cola y de la API, y en el móvil con dos personas al menos el gasto repetido y la edición en conflicto | Tests hechos; prueba con dos personas, pendiente | Cola y revisión: `apps/mobile/src/features/gastos/offline/syncOutbox.test.ts` y `ReviewChangesScreen.test.tsx`. API: `apps/api/src/modules/gastos/application/expense-use-cases.test.ts`, `apps/api/src/modules/gastos/http/routes.test.ts` y `apps/api/src/app.int.test.ts` (409 `EXPENSE_CHANGED`, 410 `EXPENSE_DELETED`, repetidos). Prueba en el móvil con dos personas | |
| 10 | Un gasto en otra divisa hecho sin red queda provisional y, al sincronizar, toma el tipo oficial de su fecha | Hecho en código; prueba en el móvil, pendiente | `apps/mobile/src/features/gastos/offline/applyPending.test.ts` (22.222 JPY sin red), `packages/shared/src/expenses/rates.test.ts` y `apps/api/src/app.int.test.ts` (tipo oficial al sincronizar) | |
| 11 | Los ficheros solo se sirven por la API, con el permiso comprobado; borrar un viaje borra sus ficheros en R2 | Hecho en código; humo en staging, pendiente | `apps/api/src/modules/cartera/application/cleanup.test.ts`, `apps/api/src/modules/medios/application/cleanup.test.ts`, `apps/api/src/platform/in-memory-file-storage.test.ts` y `apps/api/src/app.int.test.ts` (borrar la última cuenta de un viaje borra sus reservas y ficheros). Prueba de humo en staging: subir y bajar un fichero y una foto | |

Criterio añadido por la regla de la fase 4 (no está en el §7): cada pantalla nueva está en `apps/mobile/comparar.json` y se parece a su boceto (`pnpm --filter @app/mobile comparar`). El controlador lo comprobó tarea a tarea (ver «Pendiente / revisar» para los desvíos).

## Probar en dispositivo (móvil, contra staging)

Con el túnel de Expo. Los criterios 2 a 10, con una cuenta de prueba; el 9 necesita dos personas.

- [ ] Criterio 2: Plan, Hoy, Cartera y Gastos cambian de pestaña y «atrás» vuelve a Mis viajes.
  - OK:
- [ ] Criterio 3: reserva con foto de un QR, QR a pantalla completa con el brillo subido; otra persona no ve la reserva «Solo para mí».
  - OK:
- [ ] Criterio 4: las reservas del día salen en Hoy; un alojamiento sale con «Noche 2 de 3».
  - OK:
- [ ] Criterio 5: fotos de la galería colocadas por día y parada; las demás en «Sin ubicación».
  - OK:
- [ ] Criterio 6: visor con día, parada y autor; borrar la propia y, como organizador, la de otra persona.
  - OK:
- [ ] Criterio 7: modo avión con la app cerrada y vuelta a abrir; se ven Plan, Hoy, Cartera (ficheros y QR), Gastos y Saldos.
  - OK:
- [ ] Criterio 8: sin red, crear, editar y borrar un gasto y registrar un pago; saldos «Provisional»; al volver la red se envía una sola vez.
  - OK:
- [ ] Criterio 9 (necesita dos personas): gasto repetido y edición en conflicto.
  - OK:
- [ ] Criterio 10: un gasto en JPY o USD sin red, provisional; al sincronizar toma el tipo oficial de su fecha.
  - OK:

### Comprobaciones ⚠️ en el móvil

Cosas que los tests no pueden probar y que quedaron apuntadas en la ejecución.

- [ ] **Subida multipart real** desde un dispositivo: el `FormData` de React Native con `{ uri, name, type }` llega bien a la API (reservas y fotos).
- [ ] **`scanFromURLAsync` con Aztec y PDF417 en iOS:** lee el código de una imagen; si no lo lee, la reserva guarda la imagen y no el código.
- [ ] **`expo-image-manipulator` quita el EXIF:** subir una foto con GPS da 201 y en R2 no queda segmento Exif (la API solo rechaza APP1 Exif antes del primer SOS, Ruling 20; la garantía real es la recodificación de la app).
- [ ] **Android y la ubicación:** el selector puede ocultar la ubicación de la foto (sin `ACCESS_MEDIA_LOCATION`); entonces la foto se coloca solo por día.
- [ ] **Tarjeta «Con conexión»** del boceto Sin conexión: en `comparar` queda bajo las reservas, por debajo del pliegue; mirar que se alcanza al desplazar.
- [ ] **Renovación de sesión con 401:** el 401 de la renovación pasa «expired» y lo guardado se queda en el móvil, aislado, hasta que entre la misma cuenta (lo cubre `apps/mobile/src/lib/api.test.ts`, falta verlo en un móvil).
- [ ] **Miniaturas con token caducado:** las miniaturas de las fotos no fallan en silencio al caducar el token.

## Decisiones de la ejecución

Cada línea: decisión, en una frase.

1. Las líneas API (tareas 4 a 7) y app (8 a 10) van en paralelo tras la tarea 3, en worktrees aparte; los choques se resuelven al unir.
2. `DELETE /pagos/{settlementId}` de un pago que no existe en un viaje con acceso da 204 (idempotencia de la cola); 404 solo para quien no es miembro.
3. Si `grupo.MemberLeft` no trae el perfil de quien sale, se añade al evento; ya traía `actorProfileId`, así que no hizo falta.
4. `ci.yml` y la acción compuesta se validan en local; la prueba real es el CI de la PR de la fase.
5. T3 y T4 en paralelo con T1 desde el mismo punto; T2 tras T1 (mismo paquete).
6. Los 409 `EXPENSE_CHANGED` y 410 `EXPENSE_DELETED` usan el sobre de error de siempre: `{ error: { code, message, details } }`.
7. `TripRates.rates` es un registro parcial: la moneda del viaje puede faltar (vale 1) y una divisa sin tipo se trata como «sin tipo guardado».
8. Los campos numéricos de multipart se leen con `z.coerce`, porque llegan como texto.
9. T5 y T8 en paralelo desde el mismo punto (sustituido en parte por el Ruling 10).
10. T8 en su worktree propio; T5 espera a unir T4 para no chocar en `app.ts`.
11. Un JPEG mal formado (que `jpegHasExif` no puede recorrer) se rechaza con 422 `PHOTO_HAS_METADATA`: ante la duda, no se guarda.
12. Los pagos no llevan lápida: un reintento tardío de registrar un pago ya deshecho lo vuelve a crear; la cola serial lo impide en la práctica.
13. El rate limit de `/tipos` es 30 por 60 s: cada lectura puede llamar a Frankfurter.
14. Los tipos de reservas se copiaron a mano en `cartera/api.ts` hasta generar el cliente.
15. «Disponibles sin conexión» se queda en la Cartera hasta la tarea 11, que lo hace verdad; la rama no se publica antes.
16. `comparar` lo ejecuta el controlador desde la copia principal, con `disenos/` y Expo web, porque los worktrees no tienen los bocetos.
17. El cambio de tipos a mano de `cartera/api.ts` por los generados lo hace la tarea 11.
18. Las claves R2 de las fotos son por intento de subida (`trips/<t>/photos/<id>/<intento>` y `-thumb`) y se guardan en la fila: evita la carrera con el mismo id.
19. La subida de fotos se limita a 30 por minuto y perfil; la app espera y reintenta ante un 429 sin perder el lote.
20. La API solo rechaza el APP1 Exif antes del primer SOS; un XMP con GPS o un Exif tras el SOS pasaría. La garantía real es que la app recodifica.
21. Al sincronizar, un borrado ya intentado que recibe 410 con `deletedBy` igual al perfil actual cuenta como hecho; si lo borró otra persona, va a revisión.
22. Un rechazo pasajero (5xx, 429, 408 tras el tope, y 503 `RATES_UNAVAILABLE`) ofrece «Reintentar» además de «Descartar»; los demás solo «Descartar».
23. Las acciones de reenviar vuelven a meter la entrada en la cola y sincronizan si hay red; nunca llaman a la API por fuera de la cola.
24. Mientras una entrada está en «por revisar», las pendientes posteriores del mismo viaje y destino esperan a que se resuelva.

## Pendiente / revisar

Pendientes de otras tareas (`minor (deferred)`), por tarea:

- **Tarea 1:** suscripción `AccountDeleted` de `gastos` sin test de cableado; un día pasado guardado a medias se vuelve a pedir siempre y, si Frankfurter cae, da 503 en vez de servir lo parcial; comentario largo en `money.ts` y `groups.join("")` repetido.
- **Tarea 3:** `TakenAtSchema` no valida que la fecha exista (2026-13-45 pasa); lo valida la subida (tarea 7).
- **Tarea 5:** reintento tras una edición ajena devuelve `possibleDuplicateOf` recalculado; carga completa para detectar repetidos; 429 de `/tipos` sin documentar; `idConflict` duplicado.
- **Tarea 6:** `undoGuestClaim` saca la cuenta sin `MemberLeft` y sus reservas privadas quedan huérfanas (nadie las ve); reintento de fichero sin comprobar el autor (no hay `uploaded_by` en `booking_files`); el test 413 no llega a `bodyLimit`; faltan int de `AccountDeleted` con reserva privada y de concurrencia de 5 ficheros; `loadWritable` exportado sin uso.
- **Tarea 7:** `discard()` tras perder la carrera sin `catch` (daría 500); `width` y `height` sin máximo (2^31 da 500, poner `.max(65535)`); sin test de `stopId` obsoleto en lectura; un reintento de subida tras un PATCH da 409.
- **Tarea 8:** «Solo para mí» al editar una reserva ajena del grupo debería ocultarse si no es tuya; en `ID_CONFLICT` al reintentar crear, pasar a `PUT`; sin tests del borrado en dos pasos, de abrir PDF ni del brillo en Android; `BookingFormScreen` tiene 597 líneas.
- **Tarea 9:** segundo reloj de 60 s que duplica `useNow` de Hoy; `bookingsOnDay` no ordena por hora (depende del orden de la API).
- **Tarea 10:** visor con «Cerrar» (el boceto lo tiene) y autor sin mes («Foto de Marta R. · octubre»); errores definitivos mostrados como fallo de conexión; colores `rgba` sueltos; `select` en línea en `usePhotos`; el texto del permiso de fotos de iOS en `app.config.ts` solo habla de tickets; cuatro copias de `*CacheReset`.
- **Tarea 10b:** el test del 415 no prueba que la foto salga de la selección; «Reintentar» sin fotos no hace nada.
- **Tarea 11:** `gcTime` infinito sin poda; botones sin red fuera del brief que siguen activos (editar reserva, colocar y borrar fotos, editar parada, archivar y eliminar viaje, mapa); el motivo solo va en `accessibilityHint` en las acciones de cabecera; «Disponibles sin conexión» se ve en viajes fuera de la ventana de descarga; `useOfflineFile` descarga dos veces; descargas sin tiempo máximo; URLs de invitación persistidas; blob y ficheros de una cuenta caducada que nunca vuelve no se barren; `drizzle-orm` de la API resuelve `expo-sqlite` como peer opcional (vigilar el despliegue de la API).
- **Tarea 12:** una edición ya enviada que llegó vuelve como `EXPENSE_CHANGED` contra la propia edición; guardar dos veces tras un cambio ajeno apila dos revisiones; `applyPending` convierte a 0 sin tipo guardado; «Provisional» aparece aunque el saldo local sea nulo; 5xx y 408 no marcan «ya intentado» (un 502 tras el commit puede dejar un rechazado de algo que existe); si `deliver` lanza a mitad, las cachés no se invalidan hasta la siguiente sincronización.
- **Tarea 13:** «Borrar el mío» suelta una edición retenida que sale como `PUT` inútil antes del `DELETE`; el día de «Tu versión» y «Su versión» sale como fecha ISO UTC sin localizar; el test del Ruling 24 no comprueba el orden de los cuerpos; el guardia de «recrear tras borrar» solo está en la interfaz.
- **Visual (comparar):** la maqueta no sirve imagen grande de foto (el visor sale negro); el título de «Elegir fotos» es de migas pequeñas y no el título grande del boceto; en Hoy la cabecera «Reservas» debería ser una etiqueta de sección en mayúsculas.
- **Desvíos del boceto aceptados:** un solo botón «Añadir fotos» (sin los chips de origen ni «Revisar paradas»), «Colocar» en un panel y el visor con «Borrar» en lugar de «Compartir».

Además:

- **Revisión final de la rama:** el servidor solo rechaza el Exif previo al primer SOS (Ruling 20); decidir si basta con la recodificación de la app.
- **Cuotas de R2:** 10 GB gratuitos; los topes (foto 1 MB, miniatura 100 KB, fichero 10 MB, 1.000 fotos por viaje) los vigilan la API y los tests.
- **Prueba en el móvil de la fase 3 con dos personas** y los criterios 6, 8 y 11 de la fase 4: siguen pendientes de la fase anterior.

## Despliegue

Pendiente (tarea 14, pasos 3 a 6):

1. PR de `fase-5` a `main`; el CI en verde; mergea el usuario.
2. Tras el despliegue automático a staging (buckets `traveltrovel-files-staging` y `traveltrovel-files-production` ya creados): prueba de humo con `GET /v1/sistema/estado`, subir y bajar un fichero de reserva y una foto con una cuenta de prueba, y comprobar en R2 que la foto no tiene EXIF.
3. Prueba en el móvil con el usuario por túnel: criterios 2 a 10, incluido el modo avión con la app cerrada y, con dos personas, el gasto repetido y la edición en conflicto.
4. Con el sí del usuario, etiqueta `v0.6.0` y prueba de humo de producción (API `/v1/sistema/estado`, web `/health`).

## Tests

Antes de la PR, en la rama: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` y `pnpm format:check` en verde. Los tests de integración corren contra un Postgres desechable de Docker. Los flujos de Maestro (`apps/mobile/e2e/cartera.yaml`, `fotos.yaml` y `viajes.yaml`) no se ejecutan en el CI; `pnpm --filter @app/mobile lint:maestro` solo comprueba que se leen.

Tiempos del CI (se rellenan con la ejecución de la PR):

| Ejecución | Trabajo más largo | Total | Notas |
| --- | --- | --- | --- |
| Primera (caché fría) | pendiente | pendiente | |
| Segunda, sin cambios (caché caliente) | pendiente | pendiente | |
