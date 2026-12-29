# TravelTrovel: fricciones de UX del lado del viaje

Auditoría de solo lectura del código (rama `fase-6a`). No se ha ejecutado la app: lo que depende del dispositivo va marcado como "por confirmar en dispositivo".

Rutas relativas a `D:\TravelTrovel\apps\mobile\src\features\` salvo que se indique otra cosa.

## Resumen: lo que arreglaría primero

1. Una foto con día asignado no se puede recolocar (alta).
2. El álbum solo enseña 4 miniaturas por día y no hay vista de todas (alta).
3. La parada no muestra fotos ni deja añadirlas (alta).
4. "Fotos del viaje" y "Diario" son dos caminos distintos con capacidades distintas, y los dos están escondidos (alta).
5. Recuerdos y vídeos del viaje no se pueden borrar ni editar (alta).
6. En "Elegir fotos", las fotos sin fecha del viaje salen desmarcadas y hay que elegirlas dos veces (alta).

## Cuántos pasos cuesta "añadir fotos al viaje"

Punto de partida: viaje abierto en la pestaña "Plan".

### Camino A, álbum

| # | Acción | Pantalla resultante |
|---|---|---|
| 0 | Desplazarse hasta el final (bajo las paradas, el timeline y la ficha) | Plan |
| 1 | Tocar "Fotos del viaje" | Álbum ("Añade tus fotos") |
| 2 | Tocar "Añadir fotos" | Galería del sistema |
| 3 | Tocar cada foto (N toques) | Galería |
| 4 | Confirmar en la galería | "Elegir fotos" |
| 5 | Solo si la foto no tiene fecha del viaje: volver a tocarla (hasta N toques más) | "Elegir fotos" |
| 6 | Tocar "Añadir N fotos" y esperar | Vuelta al álbum |

Total: **4 toques + N, más un desplazamiento**. Con 1 foto con fecha correcta, 5 toques hasta verla en la rejilla. Con fotos sin fecha, **4 + 2N**, y además quedan en "Sin ubicación": cada una cuesta otros 3 o 4 toques ("Colocar", día, parada opcional, "Guardar").

### Camino B, diario

Bajar hasta "Ficha del viaje" > "Diario del viaje" > "Añadir recuerdo" > "Elegir de la galería" > N fotos > confirmar > "Guardar en el diario". Total: **6 toques + N**, más desplazamientos.

### Desde una parada

No existe camino.

---

## 1. Entrada a las fotos

### 1.1 Entrada enterrada al final del Plan
- **Gravedad:** alta
- **Evidencia:** `viajes/ItineraryScreen.tsx:139` pinta `{photosEntry}` después de la lista de paradas y de las acciones "Ver el timeline del día" (l. 128) y "Ficha del viaje" (l. 134).
- **Por qué molesta:** con un día de 6 u 8 paradas, y más en la vista "Con fotos" (tarjetas de 168 px de portada), la entrada queda muy abajo. Es la acción más repetida durante un viaje.
- **Propuesta:** icono de cámara en la cabecera del viaje o botón "Añadir foto" junto al conmutador "Compacto / Con fotos".

### 1.2 Dos sitios para lo mismo, con reglas distintas
- **Gravedad:** alta
- **Evidencia:** el álbum solo admite imágenes de galería (`medios/pickedPhotos.ts:30` `mediaTypes: ["images"]`). Cámara y vídeo solo están en `medios/AddMemoryScreen.tsx` (l. 180 y 202). El diario solo se abre desde la ficha (`app/viajes/[tripId]/ficha.tsx`, `diaryRow`).
- **Por qué molesta:** quien entra en "Fotos del viaje" no puede hacer una foto ni subir un vídeo, y nada le dice que eso se hace en "Diario del viaje".
- **Propuesta:** un único botón "Añadir" con "Hacer foto / Elegir fotos / Elegir vídeo", disponible en álbum, diario y parada. La nota y la visibilidad, opcionales.

## 2. Elegir y subir fotos

### 2.1 Doble selección cuando las fotos no tienen fecha del viaje
- **Gravedad:** alta
- **Evidencia:** `medios/PickPhotosScreen.tsx:76` y `:126`: `.filter((item) => item.dayNumber !== null)`; el botón se desactiva con `selected.length === 0` (l. 235).
- **Por qué molesta:** la persona ya eligió las fotos en la galería y ahora las ve desmarcadas, con "Añadir 0 fotos" apagado. Pasa con capturas, fotos recibidas por WhatsApp (sin EXIF) o fotos del día anterior. La frecuencia real en iOS y Android, por confirmar en dispositivo.
- **Propuesta:** marcar todo lo elegido y avisar en el grupo "Otras fechas": "Se añadirán sin día".

### 2.2 No se puede asignar día ni parada antes de subir
- **Gravedad:** media
- **Evidencia:** `medios/PickPhotosScreen.tsx` solo agrupa por fecha; `StopPicker` no se usa ahí.
- **Por qué molesta:** obliga a subir y después colocar una a una.
- **Propuesta:** en cada grupo, un "Cambiar día o parada" que aplique a todo el grupo.

### 2.3 Sin forma de añadir o quitar más desde "Elegir fotos"
- **Gravedad:** baja
- **Evidencia:** "Abrir la galería" solo se pinta con la rejilla vacía (`PickPhotosScreen.tsx:250`).
- **Por qué molesta:** si falta una foto hay que volver atrás y repetir toda la selección, que se pierde sin aviso (`:108` `clearPickedPhotos()`).
- **Propuesta:** celda "+" al final de la rejilla que sume a lo ya elegido.

### 2.4 Progreso pobre y sin cancelar
- **Gravedad:** media
- **Evidencia:** `PickPhotosScreen.tsx:143` solo actualiza "Subiendo {done} de {total}…" en el texto del botón; subida de una en una; no hay botón de cancelar.
- **Por qué molesta:** con 40 fotos en datos móviles no se sabe cuáles van ni cuánto falta, y no hay forma clara de parar.
- **Propuesta:** barra de progreso, marca de hecho o error sobre cada miniatura y botón "Cancelar".

### 2.5 Salir durante la subida: fallos silenciosos
- **Gravedad:** alta
- **Evidencia:** `PickPhotosScreen.tsx:186` `if (!mounted.current) return;` se ejecuta antes de calcular el error. Al salir, la espera por límite de la API cancela el resto de la cola.
- **Por qué molesta:** la persona toca atrás pensando que sigue en segundo plano. Algunas fotos no llegan y nadie se lo dice. Con la app en segundo plano, el comportamiento está por confirmar en dispositivo.
- **Propuesta:** cola persistente fuera de la pantalla (como la bandeja de salida de gastos) con un aviso "3 fotos sin subir, reintentar". Mientras tanto, confirmar antes de salir.

### 2.6 El error no señala qué foto falló
- **Gravedad:** media
- **Evidencia:** `PickPhotosScreen.tsx:179` `rejected.add(item.id)` las desmarca; el texto dice "Quítala y elige otra" (`locales/es.json`, `medios.pick.*`). El botón pasa a "Reintentar" (`:231`) y queda apagado si todas fueron rechazadas.
- **Por qué molesta:** no se sabe cuál es, "quítala" no es una acción posible (ya está desmarcada y sigue en la rejilla) y "Reintentar" apagado es un callejón sin salida.
- **Propuesta:** marcar en rojo las miniaturas fallidas, ofrecer "Quitar las que fallan" y volver a "Añadir N fotos" cuando no haya nada que reintentar.

### 2.7 El texto de espera promete menos de lo que tarda
- **Gravedad:** baja
- **Evidencia:** "Seguimos en unos segundos…" con esperas de 60 s por defecto y hasta 120 s, hasta 3 veces por foto (`RATE_WAIT_MS`, `MAX_RETRY_AFTER_S`, `MAX_RATE_RETRIES`).
- **Por qué molesta:** parece colgado.
- **Propuesta:** cuenta atrás: "Seguimos en 45 s".

### 2.8 Abrir la galería no tiene estado de carga ni manejo de error
- **Gravedad:** baja
- **Evidencia:** `medios/PhotosScreen.tsx:63-86`: `void add();` sin `try/catch` ni indicador.
- **Por qué molesta:** si el selector tarda en exportar muchas fotos o falla, la pantalla no reacciona (por confirmar en dispositivo). Un doble toque podría relanzarlo.
- **Propuesta:** botón con `loading` y mensaje de error.

### 2.9 Sin conexión no se puede ni preparar la subida
- **Gravedad:** media
- **Evidencia:** `PhotosScreen.tsx:83` `disabled={!online}`. Los gastos sí tienen cola sin red (`gastos/offline/outbox.ts`).
- **Por qué molesta:** en un viaje la red falla a menudo, y justo entonces se quieren guardar las fotos.
- **Propuesta:** dejar elegirlas y encolarlas para cuando vuelva la red.

## 3. Álbum ("Fotos del viaje")

### 3.1 No hay forma de ver todas las fotos de un día
- **Gravedad:** alta
- **Evidencia:** `PhotosScreen.tsx:29` `const DAY_TILES = 4;` y `:244` `photos.slice(0, max)`. La celda "+N" abre el visor de esa cuarta foto, no una rejilla.
- **Por qué molesta:** con 80 fotos en un día hay que deslizar de una en una para encontrar la que se busca.
- **Propuesta:** tocar "+N" o el título del día abre la rejilla completa del día.

### 3.2 Una foto con día no se puede recolocar
- **Gravedad:** alta
- **Evidencia:** `useMovePhoto` solo se usa en `PlacePanel` (`PhotosScreen.tsx`), que solo recibe `album.unplaced` (`:130`). El visor (`PhotoViewerScreen.tsx:152`) solo tiene "Borrar".
- **Por qué molesta:** si la foto cae en el día o la parada equivocados (reloj de la cámara, huso horario), o con día pero sin parada (`placePhoto.ts:52`), no hay arreglo. Borrarla y subirla otra vez la coloca igual.
- **Propuesta:** "Mover" en el visor, reutilizando `StopPicker`.

### 3.3 "Colocar" va de una en una y sin elegir cuál
- **Gravedad:** media
- **Evidencia:** `PhotosScreen.tsx:176-178` `photo={placeable[0] as Photo}`.
- **Por qué molesta:** no se puede elegir qué foto colocar ni saltarse una, y cada una exige día, parada y "Guardar".
- **Propuesta:** selección múltiple en "Sin ubicación" y "Colocar N en…".

### 3.4 Título y "Sin ubicación" confunden
- **Gravedad:** baja
- **Evidencia:** `PhotosScreen.tsx:72` el título es "Añade tus fotos" aunque haya cientos; "Sin ubicación" agrupa en realidad las fotos **sin día** (`medios/album.ts`).
- **Por qué molesta:** la pantalla parece vacía o de alta, y el nombre del grupo no describe el problema.
- **Propuesta:** "Fotos del viaje" y "Sin día".

### 3.5 Los vídeos no aparecen en el álbum
- **Gravedad:** media
- **Evidencia:** `PhotosScreen` pinta solo `usePhotos` (lista de fotos).
- **Por qué molesta:** subes un vídeo y en "Fotos del viaje" no está.
- **Propuesta:** álbum mixto de fotos y vídeos.

### 3.6 No se dice quién las verá
- **Gravedad:** media
- **Evidencia:** ni "Elegir fotos" ni el pie del álbum lo dicen; solo el estado vacío ("para todo el grupo"). Las fotos de un recuerdo privado solo salen a su autor (`D:\TravelTrovel\apps\api\src\modules\medios\application\diary-use-cases.ts:88`), pero el álbum no lleva marca "Solo tú".
- **Por qué molesta:** dudas antes de subir fotos personales, y después no se distingue cuáles son privadas.
- **Propuesta:** "Las verán los N viajeros" sobre el botón de subir y un candado en las privadas.

## 4. Visor de fotos

### 4.1 Borrar devuelve al álbum, una a una
- **Gravedad:** media
- **Evidencia:** `PhotoViewerScreen.tsx:107` `if (gone) onClose();`. No hay selección múltiple en el álbum.
- **Por qué molesta:** limpiar 10 fotos repetidas son 10 ciclos de abrir, papelera, confirmar.
- **Propuesta:** pasar a la siguiente foto tras borrar y añadir "Seleccionar" en el álbum.

### 4.2 Sin zoom, sin guardar ni compartir
- **Gravedad:** media
- **Evidencia:** `medios/MediaViewer.tsx:117` es un `FlatList` paginado con imágenes `contain`, sin gesto de pellizco. El propio comentario deja "Compartir" para otra fase.
- **Por qué molesta:** ampliar una foto y guardarla en el móvil son gestos esperados en un álbum compartido.
- **Propuesta:** zoom con pellizco y doble toque; "Guardar en el móvil".

### 4.3 Dos visores distintos según desde dónde se entre
- **Gravedad:** baja
- **Evidencia:** `medios/tripMedia.tsx:49` `useMediaViewer` no tiene borrar ni el día en el contador (`:64`); el del álbum sí.
- **Por qué molesta:** la misma foto se puede borrar desde el álbum pero no desde el Plan o el Diario.
- **Propuesta:** las mismas acciones en los dos.

## 5. Plan "Con fotos", timeline del día y parada

### 5.1 La parada no enseña fotos ni deja añadirlas
- **Gravedad:** alta
- **Evidencia:** `viajes/StopCardScreen.tsx:133-134`: la portada es solo un `LinearGradient`; no hay ninguna referencia a medios en el archivo.
- **Por qué molesta:** es el sitio natural para "estoy aquí, añado una foto". Además, "Ver el lugar" desde una foto lleva a una pantalla sin esa foto.
- **Propuesta:** carrusel de la parada y botón "Añadir foto" que suba ya con día y parada.

### 5.2 Paradas sin fotos: un bloque de color sin acción
- **Gravedad:** media
- **Evidencia:** `viajes/PhotoStops.tsx:129-136`: sin medios se pinta un degradado de `STOP_HEIGHT` (168).
- **Por qué molesta:** ocupa media pantalla, parece una imagen que no carga y no invita a nada.
- **Propuesta:** hueco compacto "+ Añadir fotos aquí".

### 5.3 Las fotos sin parada no salen en "Con fotos"
- **Gravedad:** media (por confirmar en dispositivo)
- **Evidencia:** `tripMedia.tsx` `useTripStopMedia` reparte solo por `stopId`.
- **Por qué molesta:** subes fotos del día 2 sin ubicación y el día 2 "Con fotos" dice que no hay.
- **Propuesta:** bloque "Más fotos de este día".

### 5.4 "Con fotos" no se recuerda
- **Gravedad:** baja
- **Evidencia:** `viajes/ItineraryScreen.tsx:53` y `:58`: `initialView = "compact"` en estado local.
- **Por qué molesta:** quien prefiere ver fotos tiene que cambiarlo cada vez que entra al viaje.
- **Propuesta:** guardar la preferencia en el móvil.

### 5.5 El "timeline del día" casi repite el Plan
- **Gravedad:** baja
- **Evidencia:** `viajes/TimelineScreen.tsx:43` usa el mismo `StopList`; solo añade el presupuesto.
- **Por qué molesta:** una pantalla más que aparenta ser otra cosa, sin fotos y sin botón para editar.
- **Propuesta:** poner el presupuesto en el Plan y quitar la acción.

### 5.6 "Mover a otro día" actúa al primer toque
- **Gravedad:** media
- **Evidencia:** `StopCardScreen.tsx:207` `void moveToDay(dayNumber);`, sin confirmación, deshacer ni indicador.
- **Por qué molesta:** las píldoras de día parecen un filtro; un toque accidental cambia el plan de todo el grupo.
- **Propuesta:** "Parada movida al día 3. Deshacer".

### 5.7 Día vacío sin acción
- **Gravedad:** baja
- **Evidencia:** `viajes/ItineraryParts.tsx:160` solo muestra "Este día aún no tiene paradas."
- **Por qué molesta:** hay que descubrir que se añade desde "Editar itinerario".
- **Propuesta:** botón "Añadir parada" en el estado vacío.

## 6. Diario

### 6.1 Ni editar ni borrar recuerdos
- **Gravedad:** alta
- **Evidencia:** `medios/DiaryScreen.tsx:165` (`Entry`) no tiene acciones; `deleteMemory` solo se usa en `AddMemoryScreen.tsx` para limpiar intentos fallidos. La API sí permite cambiarlos (`medios/application/memory-use-cases.ts:116`).
- **Por qué molesta:** una errata en la nota o un recuerdo compartido por error se quedan así.
- **Propuesta:** menú en cada recuerdo propio: editar nota, parada y visibilidad; borrar.

### 6.2 Los vídeos del viaje no se pueden borrar
- **Gravedad:** alta
- **Evidencia:** no hay ninguna llamada de borrado de vídeo en `medios/`; la única papelera es la del visor de fotos.
- **Por qué molesta:** un vídeo subido por error queda visible para el grupo. Es un problema de control sobre lo propio.
- **Propuesta:** "Borrar" en el visor para vídeos propios y para el organizador.

### 6.3 Vídeo sin indicador mientras se prepara
- **Gravedad:** media
- **Evidencia:** `AddMemoryScreen.tsx:202-205`: `videoFromGallery` no activa `busy` antes de `await pickVideo()`. En la publicación de planes sí se hace, con el comentario "en iOS el selector tarda unos segundos en recodificar" (`planes/publish/StopAlbumScreen.tsx`, `addVideo`).
- **Por qué molesta:** la pantalla parece no haber hecho nada y se vuelve a tocar.
- **Propuesta:** estado "Preparando vídeo…".

### 6.4 El límite de 30 s se descubre tarde y la subida larga no informa
- **Gravedad:** media
- **Evidencia:** `medios/pickVideo.ts:58` rechaza tras elegir; el botón dice solo "Elegir un vídeo". Plazo de subida de minutos (`stopMedia.ts`, `videoUploadTimeoutMs`) con un spinner en "Guardar".
- **Por qué molesta:** se elige un vídeo largo para nada (Android no recorta; por confirmar en dispositivo) y luego se espera a ciegas.
- **Propuesta:** "Vídeo (máx. 30 s)", recorte si es posible y porcentaje de subida.

### 6.5 Espera de ubicación muda y permiso sin explicación
- **Gravedad:** media
- **Evidencia:** `AddMemoryScreen.tsx:194-195`: `setLocating(true)` y espera de hasta 8 s; solo desactiva botones. `viajes/requestDeviceLocation.ts` pide el permiso directamente, sin el `LocationPanel` que usan "Hoy" y el mapa.
- **Por qué molesta:** tras hacer la foto no aparece (la vista previa no se actualiza hasta que acaba la espera) y salta un permiso sin contexto.
- **Propuesta:** mostrar la foto al instante, "Buscando dónde estás…" y explicar el permiso antes.

### 6.6 Se pierde la nota al volver atrás
- **Gravedad:** media
- **Evidencia:** `AddMemoryScreen.tsx:105` `useGoBack` sin confirmación; no hay `usePreventRemove` ni `BackHandler` en la app.
- **Por qué molesta:** un gesto de deslizar borra la nota de hasta 500 caracteres y las fotos elegidas.
- **Propuesta:** "¿Descartar el recuerdo?" si hay contenido, o guardar borrador.

### 6.7 Elegir de la galería sustituye, no suma
- **Gravedad:** baja
- **Evidencia:** `AddMemoryScreen.tsx:160` `choose` reemplaza `media`; no hay forma de quitar una foto suelta.
- **Por qué molesta:** hacer dos fotos con la cámara es imposible: la segunda borra la primera.
- **Propuesta:** acumular, con "x" en cada miniatura.

### 6.8 "Guardar" apagado sin explicar
- **Gravedad:** baja
- **Evidencia:** `AddMemoryScreen.tsx:307` `disabled={media === null || busy || !online}`.
- **Por qué molesta:** quien solo quiere escribir una nota no entiende por qué no puede.
- **Propuesta:** "Añade una foto o un vídeo para guardar".

### 6.9 La foto de cámara podría no quedar en el carrete
- **Gravedad:** media (por confirmar en dispositivo)
- **Evidencia:** `AddMemoryScreen.tsx:180` usa `launchCameraAsync` y no hay ningún guardado en la galería.
- **Por qué molesta:** la persona cree tener la foto en el móvil y solo existe la copia reducida de la app.
- **Propuesta:** guardar el original en el carrete u ofrecerlo.

## 7. Elegir día y parada

### 7.1 Chips que crecen con el viaje
- **Gravedad:** media
- **Evidencia:** `medios/StopPicker.tsx:29` pinta un chip por cada día con ajuste de línea; los viajes admiten hasta 90 días.
- **Por qué molesta:** en viajes largos el selector llena varias pantallas y empuja "Guardar" fuera.
- **Propuesta:** fila horizontal centrada en el día detectado o lista desplegable.

## 8. Crear viaje, añadir sitio y añadir gasto

### 8.1 Nuevo viaje: el nombre es obligatorio y va antes del destino
- **Gravedad:** media
- **Evidencia:** `viajes/TripFormScreen.tsx:132` campo `name` sin valor por defecto.
- **Por qué molesta:** es la primera decisión y la menos importante.
- **Propuesta:** destino primero y nombre rellenado con él, editable.

### 8.2 Búsqueda de destino en dos tiempos
- **Gravedad:** baja
- **Evidencia:** `viajes/DestinationPicker.tsx:119`: hay que tocar "Buscar". Es una restricción deliberada (política de Nominatim).
- **Por qué molesta:** se espera autocompletado.
- **Propuesta:** mantenerlo mientras no cambie el proveedor y dejar clara la tecla "Buscar" del teclado.

### 8.3 "Guardar viaje" y "Añadir parada" sin indicador
- **Gravedad:** baja
- **Evidencia:** `TripFormScreen.tsx:123` `disabled={isSubmitting}` y `StopForm.tsx:157` `disabled={busy}`, sin `loading`.
- **Por qué molesta:** el botón se atenúa y parece roto. Otras pantallas sí muestran spinner.
- **Propuesta:** usar `loading`.

### 8.4 La hora se escribe a mano
- **Gravedad:** media
- **Evidencia:** `StopForm.tsx:102` campo de texto "HH:mm" con teclado normal; en gastos, fecha y hora también son texto (`gastos/ExpenseFormScreen.tsx:524` y `:533`).
- **Por qué molesta:** hay que buscar los dos puntos y acertar el formato; el viaje usa calendario y aquí no.
- **Propuesta:** selector nativo de hora y fecha.

### 8.5 Gasto: escanear el ticket borra lo ya escrito
- **Gravedad:** media (por confirmar en dispositivo)
- **Evidencia:** `gastos/ScanReceiptScreen.tsx:185` `router.dismissTo(...)` con parámetros y `D:\TravelTrovel\apps\mobile\app\viajes\[tripId]\gasto\nuevo.tsx:19` `key={JSON.stringify(prefill ?? null)}`, que monta el formulario de nuevo.
- **Por qué molesta:** descripción, reparto o parada elegidos antes de escanear se pierden.
- **Propuesta:** fusionar lo leído con lo ya escrito.

### 8.6 Gasto: "Guardar" apagado sin pista y descripción obligatoria
- **Gravedad:** baja
- **Evidencia:** `ExpenseFormScreen.tsx:389` `disabled={amountMinor === null || !split.valid}`; `:309` exige descripción. El importe (`:399`) no toma el foco al abrir.
- **Por qué molesta:** un toque de más para escribir el importe y un campo obligatorio que la categoría ya podría cubrir.
- **Propuesta:** `autoFocus` en el importe y descripción por defecto según la categoría.

## Lo que funciona bien

- Las fotos se colocan solas por fecha y ubicación, y se suben sin metadatos (`medios/upload.ts`, `preparePhoto.ts`).
- Reintentar no duplica: ids generados en el móvil, en fotos, recuerdos, viajes y paradas.
- El límite de subidas se gestiona solo, esperando y siguiendo (`PickPhotosScreen.tsx`).
- El diario distingue guardado parcial: "Se han guardado 2 de 5 fotos".
- Sin red, los botones se apagan y dicen "Necesita conexión"; las miniaturas se guardan con wifi.
- Borrar fotos y paradas pide confirmación y explica el alcance.
- "Solo ver" no muestra acciones que no puede usar.
- Gastos tiene buenos valores por defecto (pagador, reparto, moneda, fecha) y cola sin conexión.
- El calendario de fechas del viaje es claro (ida, vuelta, noches) y el destino sesga la búsqueda de sitios.

## Límites de esta auditoría

- No se ha probado en dispositivo ni en la maqueta.
- No se ha medido el tamaño real de las zonas táctiles en pantalla. En el código revisado, los botones principales respetan 44 px (o usan `hitSlop`), así que no se reporta ningún problema grave ahí.
- No se han revisado cartera, liquidaciones, invitaciones ni el lado de planes públicos.
