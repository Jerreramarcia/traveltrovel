# Fase 5 · Cartera, fotos y sin conexión: diseño

- Fecha: 2026-12-23
- Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 5 y §10) y de `docs/superpowers/specs/2026-12-23-fase-4-gastos-design.md`. Esos documentos siguen siendo la fuente de verdad. Este solo fija las decisiones abiertas de la fase 5.
- Bocetos:
  - 7 (Cartera), 19 (Añade tus fotos), 65 (Sin conexión), 115 (Código QR), 135 (Visor de foto) y 141 (Elegir fotos);
  - además, Detalle de reserva (`ReservaDetalle`) y la barra inferior del viaje del boceto 7.
  - El 118 (Vídeo del plan) es de los planes de la fase 6: no se hace.

  Están en `disenos/*.dc.html`, sin seguimiento en git. Sus datos son orientativos. El aspecto visual sí se sigue.

## 1. Qué es y por qué

Durante el viaje el grupo suele estar sin datos o con roaming caro. Hoy la app sin red no enseña nada. En esta fase:

- un viaje en curso o próximo se ve entero sin red: plan, Hoy, reservas con su QR, gastos y saldos;
- sin red se pueden apuntar, editar y borrar gastos y pagos, y se sincronizan al volver la red;
- el grupo guarda sus reservas en una **Cartera**, compartidas o privadas;
- el grupo sube **fotos** del viaje a un álbum común, colocadas por día y parada.

Lo más importante para el usuario es no quedarse sin el QR o el localizador en el aeropuerto, y poder apuntar gastos aunque no haya red.

## 2. Objetivos

1. **Orden** (primera tarea, sin cambios visibles en la app). Los pendientes de la fase 4 que tocan lo que esta fase usa (lista completa en `docs/fases/fase-4-checklist.md`, «Pendiente / revisar»):
   - Frankfurter: un día pasado guardado sin alguna divisa se vuelve a pedir; `getRates` y `putRates` entran en el `try` (un fallo de caché no tumba una respuesta buena);
   - `gastos.receipt_reads` se borra en un suscriptor de `AccountDeleted`;
   - `parseAmount`: «0.500» en JPY y los ceros a la izquierda («007») se rechazan o se leen bien, con test;
   - los pasos de setup repetidos cuatro veces en `ci.yml` pasan a una acción compuesta.

2. **Barra del viaje con Cartera**: Plan · Hoy · Cartera · Gastos, como en el boceto 7. Mismo estilo de cápsula flotante solo con iconos.

3. **Cartera** (boceto 7, Detalle de reserva y boceto 115):
   - Una reserva tiene:
     - tipo: vuelo, alojamiento, transporte, actividad u otro;
     - título («Vuelo Madrid → Osaka»);
     - fecha y hora de inicio, y fecha de fin opcional (alojamiento). Son **fecha y hora locales tal como vienen en la reserva**, sin zona, igual que las paradas (`YYYY-MM-DD` y `HH:mm`) [decisión de Claude: un vuelo sale en una zona y llega en otra; la persona copia lo que pone el billete];
     - localizador opcional;
     - notas libres opcionales (terminal, asiento, pasajero, plazas…);
     - precio opcional, como dato informativo: **no crea un gasto**;
     - de 0 a 5 ficheros adjuntos (foto o PDF);
     - un código opcional (QR, Aztec o PDF417) con su texto;
     - visibilidad: **«Para todo el grupo»** (por defecto) o **«Solo para mí»** [decidido por el usuario].
   - Lista agrupada por fecha, con «Disponibles sin conexión» como en el boceto. Cada fila muestra título, fecha, localizador y «Ver» o «Ver QR».
   - **Código:** al adjuntar una imagen, la app intenta leer el código de la imagen. Si lo lee, guarda el texto y su formato. En «Ver QR»:
     - si es QR, la app lo dibuja nítido a pantalla completa;
     - si es otro formato (Aztec, PDF417), enseña la imagen adjunta ampliada;
     - sube el brillo al abrir y lo devuelve al salir (boceto 115: «Sube el brillo para que se lea mejor. Funciona sin conexión.»).
   - **Hoy** enseña las reservas del día debajo de las paradas [decisión de Claude: el boceto dice «lo colocamos en tu día»]. Una reserva con fecha de fin (alojamiento) sale en Hoy cada día de la estancia, con «Noche 2 de 3»; en la lista de la Cartera sale una vez, en su fecha de inicio, con el rango [decisión de Claude].
   - **Quién puede**:
     - reserva del grupo: la ven todos los del viaje; la crean, editan y borran organizador y viajero, como el plan;
     - reserva privada: solo la ve, edita y borra quien la creó, sea cual sea su rol (también «Solo gastos» y «Solo ver»).
   - Crear y editar reservas pide conexión.
   - Fuera: reenviar el correo de la reserva (necesita dominio y correo entrante: fase 7 «importar reservas») y leer los datos de la reserva de un PDF o una foto (fase 7).

4. **Fotos** (bocetos 19, 141 y 135):
   - Álbum común del viaje: todas las fotos las ve todo el grupo.
   - Se añaden desde la galería del móvil (boceto 141 sin Google Fotos ni iCloud). La app propone las fotos de las fechas del viaje.
   - **Colocación** (en el móvil, antes de subir): la fecha de la foto (la hora local de la cámara, sin zona) da el día del viaje comparándola con las fechas del viaje; si la foto trae ubicación, se asigna a la parada de ese día más cercana (a menos de 1 km) [decisión de Claude: umbral]. Las que no encajan quedan en «Sin ubicación» con «Colocar», que permite elegir día y parada a mano. Una foto sin fecha o con fecha fuera del viaje va a «Sin ubicación» sin día; con fecha pero sin ubicación ni parada cercana, a su día sin parada. «Colocar» deja elegir cualquier día del viaje y, opcionalmente, una de sus paradas [decisión de Claude].
   - **Privacidad:** las coordenadas de la foto nunca salen del móvil. Se sube la imagen recodificada, sin metadatos, con el día y la parada ya calculados.
   - **Tamaño:** la app sube dos versiones: la grande, con el lado mayor de 2048 px y calidad JPEG 0,8, y una miniatura de 400 px. El original sigue en el móvil.
   - Pantalla de fotos del viaje como el boceto 19: total añadidas y colocadas, una fila por día con su parada principal y el número de fotos, y «Sin ubicación».
   - **Visor** (boceto 135): foto a pantalla completa, «3 / 14», día, parada y «Foto de <nombre>»; deslizar a la siguiente. Sin «Denunciar foto» (fase 6) ni «Ver el lugar» si la foto no tiene parada.
   - Borran: quien la subió y el organizador. «Solo ver» no sube fotos [decisión de Claude: subir es escribir, como el resto de roles].
   - Subir fotos pide conexión. Si se corta a mitad, se puede reintentar desde la pantalla.
   - La entrada a Fotos está en Plan [decisión de Claude: el boceto 19 no dice desde dónde se llega; el plan del viaje es su contexto].

5. **Sin conexión** (boceto 65), enfoque 1 elegido por el usuario: guardar en el móvil lo último que se cargó, más una cola de cambios.
   - **Qué se descarga por adelantado** cuando hay red: los viajes no archivados cuya fecha de fin no ha pasado y cuya fecha de inicio está a 30 días o menos [decisión de Claude]. De cada uno: viaje, paradas, viajeros, reservas visibles para la persona con sus ficheros, gastos, saldos, y las miniaturas de las fotos.
   - **Persistencia:** lo que la app ha cargado se guarda en el disco del móvil y se usa al abrir la app sin red. Los ficheros de la Cartera y las miniaturas se guardan como ficheros en el móvil.
   - **Por cuenta** [decisión de Claude, revisión del diseño]: la caché, los ficheros y la cola se guardan bajo el id de la persona. Otra cuenta en el mismo móvil no ve nada de la anterior. Cerrar sesión borra la caché y los ficheros de esa cuenta; si hay cambios sin enviar, avisa antes y, si se confirma, también se descartan.
   - **Datos móviles** [decisión de Claude]: los datos y los ficheros de la Cartera se descargan con cualquier conexión, porque son lo que hace falta en el aeropuerto; las miniaturas de las fotos, solo con wifi. Si algo de la Cartera no se pudo descargar, la reserva lo dice («Fichero no disponible sin conexión»).
   - **Pérdida de acceso** [decisión de Claude]: si al sincronizar un viaje ya no está (te quitaron, lo archivaron o lo eliminaron), la app borra del móvil su caché y sus ficheros.
   - **Aviso sin red** como el boceto 65: «Sin conexión. Te enseñamos lo que tienes guardado en el móvil.» Lo que necesita red (mapa en directo, rutas, buscar sitios, crear o editar el plan, la Cartera o las fotos, invitar) se ve desactivado con el motivo.
   - **Editable sin red solo gastos y pagos** [decidido por el usuario, opción A]: crear, editar y borrar gastos, y registrar o deshacer pagos.
   - **Cola de cambios:** cada cambio sin enviar se guarda en el móvil, sobrevive a cerrar la app y se envía en orden al volver la red. Crear, editar y borrar el mismo gasto sin red se junta en un solo cambio (al final no se envía nada).
   - **Saldos provisionales:** el móvil los calcula con los mismos datos y los cambios pendientes, y los marca «Provisional · N cambios sin enviar». El cálculo de saldos sale de la API a un paquete compartido para que la app y la API usen el mismo código (lo prevé el §7 del spec de arquitectura).
   - **Divisas sin red:** el móvil guarda los últimos tipos de cambio que pidió. Un gasto en otra divisa sin red usa ese tipo y se marca provisional. Al sincronizar, el servidor fija el tipo oficial de la fecha del gasto y el importe puede cambiar unos céntimos. Si la persona escribió el importe cobrado a mano, se respeta.
   - **Situaciones con varias personas** [decidido con el usuario]. Ante un conflicto, la app pregunta y no resuelve a escondidas, porque es dinero. Lo pendiente queda en una lista **«Cambios por revisar»** dentro de Gastos:

     | Situación | Qué hace la app |
     |---|---|
     | Dos personas sin red apuntan el mismo gasto | Al sincronizar, si hay otro gasto del mismo día, importe, divisa y pagador, avisa: «Ana ya apuntó Cena, 45 €. ¿Es el mismo?» con «Borrar el mío» o «Son distintos». |
     | Pagos repetidos (misma pareja, importe y día) | El mismo aviso de repetido. |
     | Editas sin red un gasto que otra persona cambió | No se pisa: «Ana cambió este gasto mientras no tenías conexión», con las dos versiones y «Quedarme la mía» o «Quedarme la suya». |
     | Editas sin red un gasto que otra persona borró | «Ana lo borró», con «Volver a crearlo con tus cambios» o «Descartar». |
     | Borras sin red un gasto que otra persona editó | Pregunta si borrarlo igualmente. |
     | Te quitaron del viaje o te pasaron a «Solo ver» mientras no tenías red | Tus cambios no se guardan y la app te dice cuáles eran. |
     | Alguien entró al viaje mientras no tenías red | Tu reparto incluye a quien veías; el nuevo no entra en ese gasto. |
     | La sesión caduca sin red | Los cambios esperan a que entres con la misma cuenta. Cerrar sesión con cambios sin enviar avisa antes; si se confirma, se descartan. |
     | El viaje se archivó o se eliminó | Los cambios de ese viaje no se guardan y la app lo dice. |

## 3. No objetivos de la fase 5

- Editar sin red el viaje, las paradas, la Cartera o las fotos.
- Reenviar correos de reservas e importar reservas de PDF o fotos (fase 7).
- Google Fotos, iCloud y vídeos.
- «Denunciar foto», «Quitar la ubicación exacta al publicar», el vídeo del plan (fase 6).
- Mapas sin conexión (las teselas siguen necesitando red).
- Tiempo real: los cambios de otros se ven al recargar o al volver la red, como hasta ahora.
- Avisos nuevos por reservas o fotos [decisión de Claude: no hacen falta para el criterio de la fase].

## 4. Antiobjetivos

- Que un cambio de dinero hecho sin red se pierda o se duplique sin que nadie se entere.
- Que la ubicación exacta de una foto llegue al servidor.
- Que una reserva «Solo para mí» la vea otra persona, también por un enlace o un id adivinado.
- Que la app sin red se quede en blanco o en «Algo ha fallado» en vez de enseñar lo guardado.
- Pasar de los planes gratuitos (R2 10 GB, Neon 1 GB, Workers).

## 5. Restricciones

- Coste cero. Ficheros en **Cloudflare R2**, ya activado en la cuenta por el usuario, detrás del puerto `FileStorage`. Plan gratuito: 10 GB, 1 millón de escrituras y 10 millones de lecturas al mes, descargas sin coste.
- Topes para no pasar de los 10 GB [decisión de Claude]: foto grande hasta 1 MB y miniatura hasta 100 KB; fichero de Cartera hasta 10 MB; 1.000 fotos por viaje; 5 ficheros por reserva. La API rechaza lo que se pase con un error claro.
- La app solo habla con nuestra API. Los ficheros se suben y se descargan por la API, que comprueba el permiso en cada petición. No hay enlaces públicos de R2.
- Expo Go: solo paquetes que funcionan en Expo Go (SDK 58), como `expo-sqlite`, `expo-file-system`, `expo-image-picker`, `expo-image-manipulator`, `expo-camera` (leer códigos de una imagen), `expo-brightness`, `expo-document-picker`, `@react-native-community/netinfo` y `react-native-svg`.
- Ids UUID v7 generados por quien crea el registro (§7 del spec de arquitectura). Para la cola sin red, **el móvil genera el id** de los gastos, pagos, reservas y fotos que crea.
- Workers: los ficheros se reciben en streaming y respetan el límite de cuerpo del plan gratuito (100 MB).
- Las reglas de la fase 4 siguen: autorizar y pedir datos externos antes de `withTransaction`, repos ligados a la transacción dentro, rate limits solo con `RATE_LIMIT_1/5/30`.
- Tests de integración con la API compuesta como en producción (`createApp`, repos Drizzle, `createDb` con `max: 1`).

## 6. Cómo se construye

### 6.1 Enfoques considerados

**Sin conexión:**

1. **Guardar en el móvil lo último cargado, más una cola de cambios** (elegido por el usuario). Las pantallas siguen leyendo con TanStack Query; la caché se guarda en disco y se descarga por adelantado; los cambios de gastos y pagos van a una cola persistente. Encaja con lo que hay y es poco código nuevo. Vale porque sin red solo se editan gastos.
2. **Base de datos local y sincronización por cambios.** Más sólido y preparado para editar todo sin red, pero obliga a rehacer la lectura de todas las pantallas y a sincronizar todo el modelo: dos o tres veces el trabajo. Descartado porque el usuario eligió editar solo gastos sin red.
3. **Servicio externo de sincronización (PowerSync o similar).** Descartado: habla directamente con la base de datos, rompe la regla de que la app solo habla con la API, y su plan gratuito es limitado.

**Ficheros:**

1. **Por la API a R2 con binding** (elegido): la API comprueba permisos en cada subida y descarga y no hacen falta claves de R2.
2. **URLs firmadas de S3 directas a R2**: menos carga en el Worker, pero hace falta un token de R2 como secreto y un enlace firmado se puede reenviar mientras vive. Descartado por las reservas privadas.
3. **Neon Object Storage**: 5 GB gratis, pero sus descargas cuentan en el mismo límite de 5 GB que, al pasarse, suspende el cómputo de la base de datos. Descartado.

### 6.2 Módulo `cartera` (API, nuevo)

- Tablas en el esquema `cartera`: `bookings` (id, trip_id, owner_profile_id, visibility `group|private`, kind, title, starts_at, ends_at, locator, notes, price en céntimos y divisa opcionales, code_text, code_format, created_by, updated_at) y `booking_files` (id, booking_id, storage_key, content_type, size, position).
- Rutas bajo `/v1/viajes/{tripId}/reservas`: listar (solo las visibles para la persona), crear (con id del cliente), editar, borrar, subir fichero, descargar fichero, borrar fichero.
- Acceso con su propio puerto de miembros del viaje, como `gastos` (no importa `grupo` ni `viajes`).
- Una reserva privada de otra persona da **404**, nunca 403, para no revelar que existe.
- Suscriptores: `TripDeleted` borra reservas y ficheros; `AccountDeleted` borra las reservas privadas de esa persona y deja las del grupo con el autor anonimizado; salir del viaje borra sus reservas privadas de ese viaje.

### 6.3 Módulo `medios` (API, nuevo)

- Tabla `medios.photos` (id, trip_id, uploaded_by, day_number nullable, stop_id nullable, taken_at, storage_key, thumb_key, width, height, size, created_at).
- Rutas bajo `/v1/viajes/{tripId}/fotos`: listar (paginado por fecha), subir (grande y miniatura en la misma petición multipart, con id del cliente), descargar grande y miniatura, recolocar (día y parada), borrar.
- La API comprueba el tipo real del fichero (cabecera JPEG) y los topes de §5; no procesa imágenes. Solo rechaza el segmento APP1 `Exif` que aparece antes del primer SOS (Ruling 20): un XMP con coordenadas o un Exif colocado después pasarían. **La garantía real de que no llegan coordenadas es que la app recodifica cada foto antes de subirla.**
- Las subidas de fotos están limitadas a **30 por minuto y perfil** (Ruling 19). Ante un 429 la app espera y reintenta sin perder el lote.
- Suscriptores: `TripDeleted` borra fotos y ficheros; `AccountDeleted` deja las fotos en el álbum con «Foto de alguien que ya no está» [decisión de Claude: son recuerdos del grupo; igual que los gastos de la fase 4 se quedan con el nombre anonimizado].
- `StopDeleted` (si existe el evento; si no, el borrado de parada) deja sus fotos en su día sin parada.

### 6.4 `FileStorage` (puerto) y adaptador R2

- Puerto en `@app/shared` o en la infraestructura común de la API: `put(key, stream, contentType, size)`, `get(key)` (stream y metadatos), `delete(key)`, `deletePrefix(prefix)`.
- Adaptador R2 con binding `FILES` (un bucket por entorno: `traveltrovel-files-staging` y `traveltrovel-files-production`), y adaptador en memoria para tests.
- Claves: `trips/<tripId>/bookings/<bookingId>/<fileId>` para los ficheros de reserva. Las de fotos son **por intento de subida** (Ruling 18 de la ejecución): `trips/<tripId>/photos/<photoId>/<intento>` y `trips/<tripId>/photos/<photoId>/<intento>-thumb`, y la fila guarda sus dos claves (`storage_key` y `thumb_key`). Así dos subidas a la vez con el mismo id no se pisan en R2. Borrar un viaje borra su prefijo.
- Las descargas llevan `Cache-Control: private` y `ETag`; la app cachea por id, que no cambia.

### 6.5 Cambios en `gastos` para la cola sin red

- Crear gasto y registrar pago aceptan el **id del cliente**. Reenviar la misma creación con el mismo id, el mismo viaje, el mismo autor y el mismo contenido devuelve el registro ya creado (idempotente). En cualquier otro caso con un id que ya existe (otro contenido, otro viaje u otro autor), **409 `ID_CONFLICT`** sin más detalle, para no revelar nada del registro existente. Lo mismo vale para reservas y fotos.
- **Permisos sin red:** las reglas de la fase 4 no cambian: todos menos «Solo ver» crean, editan y borran cualquier gasto y registran pagos. Al sincronizar, cada cambio que la API rechace por permiso (403) o porque el viaje ya no está (404) sale en «Cambios por revisar» con su motivo y solo se puede descartar.
- Editar y borrar un gasto llevan la versión sobre la que se hicieron (`updatedAt` del gasto o un número de versión). Si no coincide, **409 `EXPENSE_CHANGED`** con la versión actual en el cuerpo. Sobre un gasto borrado, **410 `EXPENSE_DELETED`** con quién lo borró.
- La respuesta de crear gasto y pago incluye `possibleDuplicateOf` (ids de gastos o pagos del mismo día, importe, divisa y pagador, o de la misma pareja e importe) para el aviso de repetido.
- Ruta de tipos de cambio para guardar en el móvil: devuelve los últimos tipos de la divisa del viaje.
- Cálculo de saldos y de transferencias sugeridas a un paquete compartido (`@app/shared` o un paquete nuevo de dominio), usado por la API y por la app.

### 6.6 La app

- Cuarta pestaña Cartera en `(pestanas)`, con el `tripId` por `useTripTabId` como las otras.
- Persistencia de TanStack Query en disco con `expo-sqlite` (kv-store) y un persistidor; descarga por adelantado al abrir la app y al volver la red; detector de red con NetInfo.
- Cola de cambios propia y persistente para gastos y pagos, con los estados «sin enviar», «enviando», «por revisar». La lista «Cambios por revisar» resuelve cada conflicto con las acciones de la tabla de §2.5. Además (Rulings 22 a 24):
  - un cambio rechazado por algo pasajero (error del servidor, 429, 408 o `503 RATES_UNAVAILABLE`) ofrece «Reintentar» además de «Descartar»; el resto de rechazados solo se pueden descartar;
  - las acciones de la lista reenvían a través de la cola, nunca llaman a la API por fuera de ella;
  - mientras un cambio espera en «por revisar», los cambios posteriores del mismo viaje y gasto o pago esperan a que se resuelva.
- Ficheros de la Cartera y miniaturas en `expo-file-system`, borrados al salir del viaje, al borrarse el viaje y al cerrar sesión.
- Pantallas nuevas fieles a sus bocetos: Cartera, Detalle de reserva, Añadir/Editar reserva, Código QR, Fotos, Elegir fotos, Visor, y el estado Sin conexión.
- Flujos de Maestro nuevos o ampliados para Cartera y Fotos (sin ejecutar, como hasta ahora).

## 7. Criterios de aceptación

1. Orden: los pendientes de §2.1 resueltos con su test; el CI sigue en verde y `main-protegida` exige lo mismo.
2. La barra del viaje tiene Plan · Hoy · Cartera · Gastos, y «atrás» desde cualquiera vuelve a Mis viajes.
3. Una reserva con foto de un QR se crea, el QR se ve nítido a pantalla completa con el brillo subido, y una reserva «Solo para mí» no la ve ni la descarga otra persona del viaje (404).
4. Las reservas del día salen en Hoy.
5. Se suben fotos de la galería y quedan colocadas por día y parada según su fecha y ubicación; las demás, en «Sin ubicación»; ninguna foto subida conserva coordenadas en sus metadatos.
6. El visor muestra la foto con día, parada y autor; quien la subió y el organizador pueden borrarla.
7. Con el móvil en modo avión y la app cerrada y vuelta a abrir, un viaje en curso enseña Plan, Hoy, Cartera (con los ficheros y el QR), Gastos y Saldos.
8. Sin red se crea, edita y borra un gasto y se registra un pago; los saldos salen como provisionales; al volver la red todo se envía una sola vez.
9. Las situaciones de la tabla de §2.5 se comportan como dice, probadas con tests de la cola y de la API, y en el móvil con dos personas al menos el gasto repetido y la edición en conflicto.
10. Un gasto en otra divisa hecho sin red queda provisional y, al sincronizar, toma el tipo oficial de su fecha.
11. Los ficheros solo se sirven por la API, con el permiso comprobado; borrar un viaje borra sus ficheros en R2.

## 8. Cambio al spec de arquitectura

- §7: «Sin conexión: SQLite en el dispositivo + cola de cambios pendientes» se concreta como caché persistida de TanStack Query en `expo-sqlite` más una cola propia solo para gastos y pagos.
- §9 fila 5: el boceto 118 (vídeo) pasa a la fase 6; Google Fotos, iCloud y el correo de reservas quedan fuera (fase 7 o beta).
- §10 fase 5: decidido. Proveedor de ficheros R2 por la API; modelo de sincronización y conflictos como §2.5 de este documento.

## 9. Lo que queda al constructor (el plan)

- Orden de las tareas y cuáles van en paralelo.
- Forma exacta de la versión para editar y borrar (`updatedAt` o número), y del cuerpo de 409 y 410.
- El persistidor concreto de TanStack Query y qué consultas se excluyen.
- Cómo se dibuja el QR (librería sobre `react-native-svg`) y cómo se lee de una imagen.
- Paginación de fotos y de la lista de la Cartera.
- Textos exactos que los bocetos no dan, en `es.json`.
