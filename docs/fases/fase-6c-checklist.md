# Fase 6c · Menos fricción

Diseño: `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`. Cada tarea añade aquí lo suyo.

## Criterios

Los del spec §8. Los OK del móvil los anota el usuario; lo que no se ha probado en un dispositivo sigue sin marcar. No hay Android ni emulador en este equipo: los flujos de `apps/mobile/e2e/` están escritos y pasan `lint:maestro`, pero **no se han ejecutado**.

- [ ] Cada bloque del §2 cumple en el móvil lo que dice, con su flujo de Maestro donde lo hay.
- [ ] Una foto se añade desde la parada en 3 toques. Flujo `anadir-desde-parada.yaml`, 3 toques contados (dos en la app y la foto en el selector; confirmar el selector no cuenta).
- [ ] El caso del estudio se publica en 20 toques o menos. Contados en el flujo: 20 (ver «Cuenta de toques»); falta verlo en el móvil.
- [ ] Con la red cortada a mitad de subir 10 fotos, salir y volver: la cola termina sola o dice qué falta.
- [ ] Volver atrás en cada pantalla con trabajo sin guardar pregunta antes de descartar. Flujo `descartar.yaml`.
- [ ] Publicar no deja pasar una foto elegida sin la pregunta de personas. Cubierto por tests de Jest; falta verlo en el móvil.
- [ ] Las pruebas pendientes de la 6a (abajo).

## Cuenta de toques

`node apps/mobile/e2e/contar-toques.mjs apps/mobile/e2e/publicar-caso-estudio.yaml --max 20` da **20 toques**. El estudio daba 35 con la misma regla (spec §5.7) y el mismo caso: 3 paradas, 2 fotos cada una, una con personas, hora y precio ya puestos.

| Tramo | Toques |
|---|---|
| Perfil «Crear un plan» y paso 1 «Continuar» | 2 |
| Paso 2: «Continuar» | 1 |
| Paso 3: abrir las fotos de la primera parada | 1 |
| Parada sin personas (×2): «Elegir todas», «Siguiente parada» o «Listo», «No sale nadie» | 6 |
| Parada con personas: «Elegir todas», «Siguiente parada», marcar, «Continuar con 1 marcada», «Difuminar», pintar, «Guardar» | 7 |
| «Continuar» de Paradas, la casilla y «Enviar a revisión» | 3 |

«Elegir todas» vale porque cada parada del caso tiene justo las 2 fotos que se publican; marcando de una en una serían 23.

Para llegar a 20 (decisión del usuario, 30 dic 2026):

- Los consejos generales son opcionales.
- El resumen llega escrito con las paradas («3 paradas en Kioto: A, B y C.») si llega a 20 caracteres; se puede cambiar y nunca pisa uno escrito.
- La categoría llega marcada: «A pie» si todos los tramos del viaje son de 20 minutos o menos; si no, la que más repite el autor en sus otros planes; si no, ninguna (un toque más).

## Pruebas en el móvil

Flujos (con un build de staging; en cada archivo están sus variables y los datos que necesita):

- [ ] `pestanas`, `cuenta`, `viajes`, `cartera`, `gastos`.
- [ ] `fotos`, `diario`, `anadir-desde-parada`, `descartar`. El punto que toca la foto en el selector del sistema (`17%,40%`) y el texto de su botón de confirmar cambian con el móvil: hay que ajustarlos la primera vez.
- [ ] `planes`, `publicar`, `publicar-caso-estudio` (contar en el móvil que no hace falta ningún toque más que los del flujo).

De la 6c:

- [ ] Sin red, abre una parada de un viaje de varios días: los días de «Mover a otro día» salen apagados.
- [ ] Con red muy mala, pulsa «Añadir al viaje» y, si falla, repite sin cambiar nada: queda un solo viaje.
- [ ] Con un plan rechazado por fotos, cada miniatura dice su parada.
- [ ] Red cortada a mitad de subir 10 fotos: cerrar la app, abrirla y recuperar la red.
- [ ] En el visor, ampliar con dos dedos sin que el paso de foto robe el gesto (Android e iOS), y arrastrar la foto ampliada.
- [ ] «Guardar en el móvil» en Expo Go (Android limita la fototeca: si falla, tiene que decirlo).
- [ ] La hoja de día y parada se abre centrada en el día elegido.
- [ ] En Android, «+» en «Elegir fotos» no duplica las ya elegidas (depende de que el selector dé el nombre del archivo).
- [ ] Un vídeo de la galería, sin fecha, cae en «Otras fechas» y «Cambiar día o parada» lo coloca.
- [ ] Posición de las hojas (`formSheet`, con su desplazamiento en Android), de los avisos breves y del aviso fijo de subidas, sobre modales, teclado y botones de abajo. TalkBack lee el aviso.
- [ ] Publicar: escribir y mandar la app a segundo plano o matarla; al volver está lo escrito.
- [ ] Difuminar: pellizcar no deja trazos ni borra el anterior; el diálogo de descartar sale dentro del modal en iOS.
- [ ] El menú de un recuerdo sale junto a su botón (Android con barra de estado translúcida).
- [ ] La vuelta de difuminar sigue con la foto siguiente y termina en la parada siguiente.
- [ ] Gesto de volver de iOS en cada pantalla con trabajo sin guardar.

Pendientes de la 6a (`docs/fases/fase-6a-checklist.md`):

- [ ] Criterios 2 a 5: explorar sin cuenta, buscar, filtrar, guardar, lista «Solo yo» y modo avión con la app cerrada.
- [ ] Criterios 6 y 7: lista de grupo entre dos personas; usar un plan en un viaje y en un viaje nuevo.
- [ ] Criterios 8 a 11: publicar con una foto difuminada y un vídeo de iPhone, revisar, rechazar, corregir y aprobar; versión nueva, ocultar y borrar la foto del viaje.
- [ ] Criterios 12 a 15: difuminar, vídeo, «Con fotos» y recuerdo con la cámara.
- [ ] Vídeo en 4K generado (unos 4 segundos): exportación a 720p y subida.
- [ ] Vídeo publicado descargado de R2: no lleva ubicación.
- [ ] Texto de Teotihuacán (subir a la Pirámide de la Luna) verificado. Bloquea la etiqueta de producción.
- [ ] `revisores.yml` en staging.

Deuda de la 6a (tarea 1):

- [x] Si falla el borrado de un recuerdo vacío al salir de la pantalla, sale un aviso.
- [x] Un fallo al recargar el diario con datos en pantalla es un aviso sobre la lista.
- [x] Mientras se busca la ubicación, «Cambiar» y «Hacer foto» están apagados.
- [x] «Añadir a un viaje» vuelve a estar activo si la pantalla perdió el foco al enviar.
- [x] Sin red, «Mover a otro día» está apagado y dice por qué.
- [x] El rechazo dice la parada de cada foto marcada (`rejection.reasons[].media[].stopId`).
- [x] «Usar un plan» es idempotente con `Idempotency-Key` (24 h por cuenta; tabla `planes.use_requests`, migración 0026).

## Cerrado durante la fase

Falta verlo en el móvil (ver «Pruebas en el móvil»).

- [x] El visor ampliado ya no deja arrastrar la foto fuera de la pantalla (`992b285`).
- [x] Al terminar una subida, la foto ya no desaparece mientras llega la lista nueva (`d6cff0d`).

## Pendiente

- Desplegar la API antes que la app (migraciones 0026 y 0027): la app nueva contra la API anterior enseña la clave `planes.publish.review.field.tips` sin traducir.

- El aviso del recuerdo vacío usa el diálogo del sistema; cuando exista `Toast` se puede pasar a él.
- Las filas de `planes.use_requests` caducan a las 24 h pero solo se borran con la cuenta. **Resuelto (6b, tarea 1):** una clave caducada se puede volver a usar y cada reserva borra hasta 100 caducadas.
- Una petición a «usar» que muera a medias en el servidor deja su clave ocupada 24 h (409); la app manda otra al cambiar la elección o volver a entrar en la pantalla. **Resuelto (6b, tarea 1):** sin respuesta a los 2 min, la clave se da por abandonada y se reintenta.
- Un vídeo de la galería no trae fecha: en «Elegir fotos» cae en «Otras fechas» (sin día) salvo que se cambie con «Cambiar día o parada». Leerla pediría permiso de lectura de la fototeca (`expo-media-library`).
- «Cómo llegar a la siguiente» solo se puede escribir en las paradas que ya tienen tramo (medio y minutos).
- Permisos de Android de más que añade `expo-media-library` (`READ_MEDIA_VISUAL_USER_SELECTED`, `READ_EXTERNAL_STORAGE`): a `android.blockedPermissions` antes de Play.
- Repetir `test:int` sobre la misma base falla en `claimUseRequest` (quedan filas en `planes.use_requests`): hay que usar una base limpia.
- «Añadir» del álbum no dice nada si el selector del sistema falla.
- Un recuerdo en cola no sale en el diario hasta que se sube.
- «Corregir»: salir y volver antes de que conteste un guardado puede enseñar el valor anterior.
- Un guardado del borrador que el servidor rechaza borra la copia del móvil.
- Las subidas retenidas de un plan borrado se quedan en la cola hasta cerrar sesión.
- El boceto `Descartar` no está en `comparar.json`: el diálogo no tiene una ruta que lo abra en la maqueta.

**Deuda de la revisión del PR #20 que pasa a la 6b** (ver `fase-6b-checklist.md`):

- El candado «Solo tú» en el visor, en la hoja de personas y en la vista previa del paso 4; un borrador de antes con fotos «Solo tú» elegidas las lista en «Te falta». **Resuelto (6b, tarea 1).**
- El paso 2 guarda si el autor tocó el resumen y las categorías (`summaryTouched`, `categoriesTouched`). **Resuelto (6b, tarea 1).**
- Un recuerdo en cola que falló del todo se abre y se edita, y «Quitar» pregunta antes. **Resuelto (6b, tarea 1).**
- Sin red, el motivo se lee en las acciones del visor y en las filas de los detalles del viaje. **Resuelto (6b, tarea 1).**
- `TripDeleted` deja las filas de `planes.plan_uses`. **Resuelto (6b, tarea 1):** se borran sin bajar `uses`.
- Los reintentos pasajeros de la cola se agotan con reenganches seguidos. **Resuelto (6b, tarea 1):** cuentan en una ventana de 75 s.
- Tests: sin consejos en la ficha y en la revisión, dejar de guardar sin red; «y» delante de «hi» + vocal; el contador de toques sin archivo; `lint-maestro` con `e2e/comun`. **Resuelto (6b, tarea 1).**
- Los contadores del perfil → **6b, tarea 4**.

