# Fase 6c · Menos fricción — diseño

Fecha: 29 dic 2026. Sale del estudio de UX del mismo día (artifact «Estudio de fricción UX»), hecho leyendo el código de la rama `fase-6a` y con capturas de la maqueta. Va antes de la 6b (comunidad).

Los hallazgos completos, con archivo, línea, gravedad y propuesta, están en `docs/ux/2026-12-29-estudio-friccion-viaje.md` y `docs/ux/2026-12-29-estudio-friccion-planes.md`. Cuando este documento dice «hallazgo 3.2 del viaje» o «hallazgo 1.4 de planes», se refiere a esas listas.

## 1. Intención

La 6a dejó funcionando las fotos del viaje, el diario y publicar planes, pero usarlos cuesta demasiado:

- Las fotos se añaden desde tres sitios con reglas distintas, y ninguno es la parada.
- Publicar 3 paradas con 2 fotos cada una cuesta 35 toques.
- Hay trabajo que se pierde sin avisar.
- Hay cosas que, una vez hechas, ya no se pueden corregir.

Antes de abrir la app a más gente (la beta), añadir fotos, publicar y usar un plan tienen que ser fáciles y no dar sustos.

**Cómo sabremos que está hecha:**
- Una foto se añade desde la parada en 3 toques.
- Lo escrito no se pierde por volver atrás.
- Ninguna foto con personas se publica sin que la app lo haya preguntado.
- El plan se publica en bastantes menos toques: el objetivo es 20 o menos para el caso del estudio.

## 2. Alcance

Entran las 10 prioridades del estudio y todos sus hallazgos de gravedad alta (opción A, elegida por el usuario). También entran los hallazgos de gravedad media que caen dentro de una pantalla que se rehace: si se rehace una pantalla, se rehace entera.

### Bloque 1 · Las fotos del viaje en un solo sitio
- **Una sola colección de medios del viaje.** Fotos y vídeos viven juntos, tengan nota o no. «Fotos del viaje» la muestra en rejilla por días. El «Diario» muestra lo mismo en tarjetas con nota.
- **Botón de cámara en la cabecera del viaje,** visible en Plan, Hoy, Cartera y Gastos. Abre una hoja «Añadir» con tres opciones: «Hacer foto», «Elegir fotos y vídeos» y «Escribir un recuerdo».
- **La parada enseña su carrusel de fotos y vídeos** y tiene un botón «Añadir foto aquí». Lo que se sube desde ahí lleva ya el día y la parada, sin pasar por «Elegir fotos». Una parada sin fotos enseña un hueco compacto «+ Añadir fotos aquí», no un bloque de color de 168 px.
- **El Plan del viaje se rehace con cabecera de foto** (boceto `TimelineFoto`, la alternativa C que eligió el usuario).
  - Arriba va una foto del día: la portada de la primera parada del día que tenga fotos. Si no hay ninguna, un degradado.
  - Sobre la foto van las fechas, el título (que lleva a la ficha del viaje) y dos enlaces, «34 fotos» y «Diario». El diario sale así de «Ficha del viaje».
  - El botón «Añadir» con cámara va arriba a la derecha, en blanco sobre la foto.
  - Los días van en una tarjeta que monta sobre la foto, con nombre y fecha.
  - Debajo va el resumen del día («5 paradas · ≈ 21 €»), con el conmutador de vista como dos iconos.
  - La lista de paradas va sin tarjetas.
  - «Editar itinerario» queda como enlace al final de la lista.
  - Desaparecen las fichas «Plan / Hoy», y las pestañas de abajo llevan texto.
- **Cada tramo entre paradas** muestra lo que la app calcula de verdad («≈ 2,7 km · 34 min a pie», o «≈ 6,3 km» por encima de 3 km) y un enlace «Cómo ir». El enlace abre Google Maps o Apple Maps con la ruta en transporte público de una parada a la siguiente, así que no inventa líneas ni horarios.
  - Si la parada viene de un plan cuyo autor explicó el tramo, esa explicación sale encima, en una línea: «JR Nara desde la estación de Kioto · 150 ¥».
  - Las rutas de transporte dentro de la app (línea, salidas y precio pedidos a un servicio externo) no son de esta fase: van a la fase 7, por decisión del usuario.
- **Elegir fotos:**
  - Todo lo elegido en la galería sale marcado.
  - Lo que no tiene fecha del viaje va en un grupo «Otras fechas · se añadirán sin día».
  - Una celda «+» suma más fotos sin perder la selección.
  - Cada grupo tiene «Cambiar día o parada», que se aplica a todo el grupo.
  - Las fotos y los vídeos se eligen juntos.
- **Nombres:** el título del álbum es «Fotos del viaje», no «Añade tus fotos». El grupo «Sin ubicación» pasa a llamarse «Sin día».
- **Privacidad visible:**
  - Encima del botón de subir: «Las verán los N viajeros».
  - Las fotos y los vídeos de un recuerdo privado llevan un candado y la etiqueta «Solo tú».
- La vista «Compacto / Con fotos» se recuerda en el móvil.
- Las fotos sin parada salen en «Con fotos», en un bloque «Más fotos de este día».

### Bloque 2 · La persona no pierde lo que hace
- **Borrador de publicar:**
  - Se guarda mientras se escribe, con un retardo de unos 2 s, no solo al salir de la pantalla.
  - Si falla, se dice: «Sin guardar · Reintentar».
  - Se guarda una copia local por si el sistema cierra la app.
- **Se pregunta antes de descartar** en estos casos:
  - el editor de la parada al publicar, si hay cambios;
  - difuminar, si hay trazos;
  - añadir un recuerdo, si hay nota o medios;
  - elegir fotos, si hay selección.

  El diálogo es siempre el mismo: «¿Descartar …?» con «Seguir editando» y «Descartar». Lo dispara cualquier forma de volver: la flecha, el atrás de Android y el gesto de iOS.
- **Añadir recuerdo acumula fotos:** la segunda foto de la cámara se suma, no sustituye a la primera, y cada miniatura tiene su «x».
- **«Mover a otro día»** en la parada ya no actúa al primer toque sin más: al moverla sale el aviso «Parada movida al día N · Deshacer».

### Bloque 3 · Cola de subidas
- **Todo lo que se sube a un viaje pasa por una cola persistente por cuenta,** como la de gastos sin conexión: fotos, vídeos, recuerdos y el álbum de cada parada al publicar.
  - La cola sobrevive a cerrar la app y a quedarse sin red.
  - Se reanuda al abrir la app y al volver la red.
  - Los archivos se copian al directorio propio de la app antes de ponerlos en cola.
- **Se puede salir de la pantalla mientras se sube.** Un aviso fijo en el viaje lo explica: «Subiendo 3 de 12» y, si algo falla, «2 sin subir · Reintentar».
- **Sin red se puede elegir y poner en cola.** El botón ya no se apaga: dice «Se subirán al volver la conexión».
- **Hoja de la cola:**
  - Muestra el estado de cada elemento: en cola, subiendo con porcentaje, hecho o fallado con el motivo.
  - Tiene «Reintentar», «Quitar» y «Cancelar todo».
  - Las miniaturas que fallan llevan borde de aviso.
- **La espera por el límite de la API** se muestra como cuenta atrás: «Seguimos en 45 s».
- **El vídeo** muestra «Preparando vídeo…» mientras el móvil lo recodifica, y un porcentaje mientras sube. El botón dice «Vídeo (máx. 30 s)».

### Bloque 4 · Corregir lo que ya está subido
- **Visor de fotos y vídeos.** Tiene las mismas acciones entre en él desde donde entre:
  - «Mover»: una hoja de día y parada que reutiliza `StopPicker`, con los días en fila horizontal y el detectado en el centro;
  - «Guardar en el móvil»;
  - «Borrar»;
  - ampliar con pellizco o doble toque.

  Mover y borrar solo están en lo propio y para el organizador, con los mismos permisos que hoy. Al borrar, el visor pasa a la siguiente.
- **Rejilla completa del día:** tocar «+N» o el título del día la abre. Tiene modo «Seleccionar» para «Mover N» y «Borrar N».
- **«Sin día»** permite elegir varias y «Colocar N en…».
- **Recuerdos:** cada recuerdo propio tiene un menú con «Editar» (nota, parada y quién lo ve) y «Borrar».
- **Vídeos:** se pueden mover y borrar como las fotos.
- Una foto hecha con la cámara de la app se guarda también en el carrete, con el permiso pedido en contexto.

### Bloque 5 · Publicar en menos pasos y sin sustos con las personas
- **Una sola pantalla por parada.** Sustituye a «Álbum de la parada» y a «Elige qué se publica».
  - La rejilla muestra las fotos y los vídeos del viaje de esa parada para marcarlos, más una tesela «Desde la galería».
  - Tiene «Elegir todas». Nada sale marcado por defecto: solo se publica lo que el autor elige, como en la 6a.
  - Arriba van la portada y el orden. Abajo, el botón «Siguiente parada», y «Listo» en la última.
  - La pulsación larga abre el visor para ver la foto en grande.
  - Un texto avisa: «Las fotos nuevas también se guardan en el álbum del viaje».
- **Pregunta por personas, obligatoria y por lote.** Al pulsar «Siguiente parada» o «Listo» con fotos recién elegidas, sale una hoja: «¿Sale alguien en estas fotos?». Muestra sus miniaturas y tiene dos salidas:
  - «No sale nadie»;
  - marcar las que tienen personas.

  Para cada foto marcada se elige «Difuminar caras», «No publicar esta foto» o «Tengo su permiso». No hay forma de saltarse la pregunta.
- **Avisos y textos de las personas:**
  - El aviso de personas desaparece para las fotos con «Tengo su permiso».
  - El texto dice «Puedes difuminar las caras», no «Difuminamos».
  - Tras difuminar se ve una sola tesela con la etiqueta «Difuminada», no la original y la copia.
- **Difuminar:**
  - Los círculos de cada trazo desaparecen al soltar.
  - Se puede ampliar con pellizco.
  - «Guardar» muestra que está cargando.
- **Validación en cada paso:** junto a «Continuar» aparece «Te falta: …». Cada falta, al tocarla, lleva a su campo o a su parada. Los errores se calculan con el valor actual, así que desaparecen al corregir.
- **Paso 2:** los 3 campos de consejo salen ya pintados. El paso se llama «Detalles», y «Gratis» es una línea de texto, no una ficha que parece elegida.
- **Paso 3:**
  - «Falta tu consejo» va en tono neutro con «(opcional)».
  - El precio se elige con fichas en la propia tarjeta y tiene «Aplicar a todas».
- **Paso 1:** «Qué usaremos» es una lista con iconos informativos, no con casillas.
- **Paso 4:**
  - Hay una vista previa real: la ficha del plan (`PlanScreen`) en modo vista previa, con portada, fotos, resumen y paradas.
  - El botón dice «Enviar a revisión».
  - Bajo el botón apagado: «Marca la casilla para enviar».
- **Entradas para publicar:**
  - «Publicar como plan» en la ficha del viaje.
  - Una invitación cuando el viaje ha terminado.
- **El editor de la parada** tiene en cuenta la zona segura, para que nada quede bajo la muesca.
- **«Cómo llegar a la siguiente», opcional.** El editor de la parada tiene este campo, de 200 caracteres como máximo, junto al medio y los minutos que ya existen. El ejemplo del campo dice: «JR Nara desde la estación de Kioto, 2 paradas, 150 ¥».
  - La ficha del plan lo enseña bajo el tramo.
  - Al usar el plan en un viaje, se copia al tramo de esa parada del viaje.

### Bloque 6 · Corregir un plan rechazado
- Hay una sola pantalla con las correcciones, la nota del revisor, la casilla y «Enviar a revisión».
- Cada punto abre directamente su parada o su campo. Al guardar, se vuelve a esta pantalla y el punto queda marcado como «Hecho».
- Tocar una parada en «Nueva versión» ya no crea una versión: hay un botón explícito «Editar paradas».

### Bloque 7 · Usar planes de otros
- **Ficha del plan:**
  - El pie tiene «Usar este plan» como botón principal y el marcador como secundario.
  - El marcador refleja si el plan está guardado y alterna en el mismo sitio.
  - Guardar no cambia de pantalla: sale un aviso breve con «Añadir a lista». La pantalla «Plan guardado» queda solo para cuando se vuelve de crear una cuenta.
- **«Añadir a mi día»** cierra la hoja y deja a la persona en el plan, con el aviso «Añadida al día N · Ver». La app recuerda el último viaje y el último día elegidos.
- **Un solo icono para guardar:** el marcador. Desaparece el corazón.
- **«Usar este plan» empieza por la fecha.** Sustituye a «Úsalo tal cual». Lo pidió el usuario porque parecía que había que crear el viaje antes.
  - Primero se pregunta «¿Cuándo empiezas?», con la opción por defecto «Viaje nuevo a {ciudad}» y la fecha de llegada a la vista.
  - Con la fecha, el botón «Crear viaje con este plan» crea el viaje con los días del plan.
  - Debajo, como opción secundaria, «O añádelo a un viaje que ya tienes», con los viajes donde cabe y el día desde el que cabe. Los que no encajan salen apagados y dicen por qué.
  - Si se elige un viaje existente, el botón pasa a «Añadir al viaje».
  - La lógica no cambia: es la misma llamada de `UsePlanScreen`.

### Bloque 8 · Coherencia: colores y botones apagados
- **El rojo `cta` sigue siendo el de las acciones principales,** como en el boceto. Los avisos y las faltas que no son errores pasan a ámbar (`warning`): «Sin día», «Falta tu consejo» y el aviso de personas.
  - El rojo de peligro queda para borrar y para los errores reales.
  - El ámbar de los textos sobre fondo claro cumple AA. Si no la cumple, se oscurece en `palette.ts`.
- **Todo botón principal apagado dice qué falta** en una línea debajo. Afecta a:
  - publicar;
  - guardar recuerdo;
  - difuminar;
  - gasto;
  - usar plan;
  - elegir fotos.
- **Un solo color para la acción principal:** «Añadir N fotos» deja de ser verde.
- **La bienvenida** dice «Publicar mis viajes para que otros los usen» y deja de prometer «ganar dinero».

## 3. Fuera de esta fase

Lo que queda va a deuda, en el checklist de la fase:
- los hallazgos de gravedad media y baja del estudio que no caen en una pantalla que se rehaga, como los de búsqueda, listas de guardados, gastos, la hora escrita a mano y el escáner de tickets;
- detectar caras automáticamente;
- subir en segundo plano con la app cerrada.

- Las rutas de transporte público dentro de la app pasan a la fase 7 (Planificar), por decisión del usuario. Son la línea, la estación, las próximas salidas y el precio, pedidos a un servicio externo. El proveedor irá detrás de un puerto, y la primera opción es HERE Public Transit con su plan gratuito (unas 1.000 peticiones al día, sin tarjeta). La ruta se pedirá solo al tocar «Cómo ir» y se guardará un rato en caché. Si falla, queda el enlace a Mapas.

### Decisiones del usuario sobre los bocetos (29 dic 2026)
- **Plan del viaje:** la alternativa C, con cabecera de foto (`TimelineFoto`).
- **Pestañas del viaje:** con texto. Se quitan las fichas «Plan / Hoy».
- **En la parada:** «Mover a otro día» pasa a una fila que abre un selector y avisa con «Deshacer».
- **Usar un plan:** empieza por la fecha (`UsarPlan`). El botón de la ficha dice «Usar este plan».
- **El resto de bocetos del §7:** aprobados.

## 4. Restricciones

- **Coste cero:** solo librerías gratuitas de Expo. Se añade `expo-media-library` para guardar en el carrete, con versión fija.
- **Privacidad de la 6a, intacta:**
  - solo se publica lo que el autor elige;
  - una foto con personas se publica solo difuminada o con permiso;
  - la copia difuminada es un JPEG nuevo sin metadatos;
  - el servidor sigue rechazando `PLAN_ORIGINAL_BLURRED` (422).
- **Pantallas fieles a su boceto.** Las pantallas nuevas o rehechas tienen un boceto nuevo en `disenos/` (lista en el §7), y el usuario lo aprueba antes del plan. El aspecto lo marcan los bocetos; sus datos son de ejemplo.
- **Arquitectura de siempre:**
  - los módulos solo se hablan por puertos cableados en `app.ts`;
  - las features de la app solo se importan por su `index.ts`;
  - las query keys van por cuenta, con `*CacheReset`;
  - los cambios de API son aditivos y llevan contrato en `@app/contracts`.
- **Accesibilidad:**
  - zonas táctiles de 44 px o más;
  - cada icono de acción con etiqueta accesible;
  - cada gesto (pellizco, pulsación larga, arrastrar) tiene un botón equivalente.
- **Textos** en español, en `locales/es.json`, con mayúscula solo al principio.
- **Pruebas:**
  - TDD;
  - la integración, solo en una Postgres de Docker desechable;
  - los flujos de Maestro (`planes.yaml`, `publicar.yaml`, `diario.yaml`) se actualizan;
  - `check:maqueta` y `comparar` siguen funcionando, con entradas nuevas para los bocetos nuevos.

## 5. Enfoques y decisiones

### 5.1 La colección única de medios
1. **Leer el feed del diario como fuente del álbum.** Ya mezcla fotos y vídeos, pero va agrupado por recuerdo y paginado por fecha, y no sirve bien a una rejilla por días.
2. **Un endpoint nuevo `GET /v1/viajes/{tripId}/medios`** que devuelva fotos y vídeos mezclados. Duplica lo que ya hacen `fotos` y `medios-por-parada`.
3. **Añadir `GET /v1/viajes/{tripId}/videos`, simétrico a `fotos`, y mezclar en la app.** Es aditivo y pequeño, y los vídeos por viaje son pocos.

**Decisión de Claude: 3.** El álbum y el diario pasan a ser dos vistas de la misma consulta. No hay cambios en la base de datos.

### 5.2 La cola de subidas
1. **Subir dentro de la pantalla, como hoy.** Es lo que causa los fallos silenciosos.
2. **Una cola persistente en primer plano** que se reanuda al abrir la app y al volver la red, copiando el modelo de `gastos/offline` (`outbox.<profileId>.v1` en el almacén clave-valor, con un sincronizador montado en la raíz).
3. **Subidas en segundo plano del sistema.** Son poco fiables en Expo sin código nativo y difíciles de probar.

**Decisión de Claude: 2.** Lo que necesita la app cerrada queda fuera.

### 5.3 La pregunta por personas
1. **Un valor nuevo `unknown` en `PEOPLE_MODES`.** Obliga a cambiar la API, la validación de publicar y los datos de la 6a.
2. **La pregunta por lote en la app** al salir de la pantalla de la parada, solo para las fotos elegidas en esa visita. Las que ya estaban en el borrador se consideran contestadas, porque entraron por el mismo flujo.

**Decisión de Claude: 2**, con una garantía estricta. Una foto recién marcada no entra en la selección del borrador, ni se autoguarda, hasta que tiene respuesta. Mientras, vive solo en el estado local de la pantalla. Si la app se cierra antes de responder, esa marca se pierde, y es preferible a publicar sin preguntar. Los borradores de la 6a no se migran porque no hay usuarios en producción.

### 5.5 Publicar y la cola de subidas
Publicar sigue necesitando red, como en la 6a. Lo que se añade «Desde la galería» en la pantalla de la parada pasa por la cola (§2, bloque 3). La tesela muestra su progreso, y la foto entra en la selección cuando el servidor la ha recibido. Mientras haya fotos subiendo:
- se puede seguir a la siguiente parada;
- «Enviar a revisión» muestra «Te falta: 2 fotos subiendo».

Si una falla, la tesela lo dice y ofrece «Reintentar» o «Quitar». **Decisión de Claude.**

### 5.6 «Hecho» en la corrección de un plan rechazado
Un punto queda «Hecho» cuando la persona lo abre desde la lista y guarda su parada o su campo. Los motivos sin parada ni campo («contenido copiado», «otro») tienen una casilla «Lo he revisado». El estado se guarda en el móvil, por borrador. «Hecho» es solo una guía: no bloquea «Enviar a revisión». Lo que bloquea son las faltas que ya calcula el servidor (`faltan`). **Decisión de Claude.**

### 5.7 Cómo se cuentan los toques
Mismo caso y misma regla que el estudio:
- **Inicio y fin:** desde «Publicar» en Perfil hasta «Plan enviado a revisión».
- **Qué cuenta:** cada toque en la app y cada foto tocada en el selector del sistema.
- **Qué no cuenta:** las pulsaciones del teclado.
- **Partida:** los campos de texto obligatorios empiezan vacíos. El estudio da 35 con esta regla.

Si el diseño no baja de 20, el plan lo dice y propone qué valores por defecto añadir, sin quitar la pregunta de personas ni la casilla. **Decisión de Claude.**

### 5.4 La vista previa del paso 4
1. **Ampliar la tarjeta actual.** Se queda corta.
2. **Reutilizar `PlanScreen` en modo vista previa,** alimentado con el borrador mediante un adaptador en la app.

**Decisión de Claude: 2.**

## 6. Cambios de API, todos aditivos

| Ruta o campo | Para qué |
|---|---|
| `GET /v1/viajes/{tripId}/videos` (con cursor, como `fotos`) | La colección única |
| `PATCH /v1/viajes/{tripId}/videos/{videoId}` con `{ dayNumber, stopId }` | Mover vídeos |
| `private: boolean` en `Photo` y `Video` (verdadero si van en un recuerdo privado) | El candado «Solo tú» |
| `note: string (≤ 200) \| null` en `TravelToNext` de los planes y sus borradores | «Cómo llegar a la siguiente» del autor |
| `travelNote: string (≤ 200) \| null` en las paradas del viaje (de solo lectura en la app; lo rellena usar un plan) | Enseñar en el viaje la explicación del autor |

Borrar vídeos (`DELETE …/videos/{id}`) y editar recuerdos (`PATCH …/recuerdos/{id}`) ya existen: solo falta usarlos desde la app.

Hay dos migraciones, aditivas y con columnas que admiten nulo:
- `travel_note` en las paradas de los planes y en las de sus borradores;
- `travel_note` en `viajes.stops`.

`private` se calcula con una consulta, sin columna nueva. Al usar un plan, la nota del tramo se copia a `travel_note` de la parada del viaje, y se sigue escribiendo la línea «Después: …» en las notas de la parada, como hasta ahora (`use-plan.ts`).

## 7. Bocetos nuevos

Van en `disenos/` y se aprueban antes del plan. Los nombres son orientativos:

| Boceto | Qué muestra |
|---|---|
| `TimelineFoto.dc.html` | El Plan del viaje con cabecera de foto, días en tarjeta, tramos con «Cómo ir» y «Editar itinerario». Elegido por el usuario; sustituye a `TimelineCamara` y a las variantes A y B, que quedan descartadas |
| `HojaAnadir.dc.html` | La hoja «Añadir» |
| `ParadaFotos.dc.html` | La parada con su carrusel y «Añadir foto aquí»; el estado vacío compacto |
| `FotosViaje.dc.html` | El álbum único: aviso de la cola, días con fotos y vídeos, candado, «Sin día» |
| `FotosDia.dc.html` | La rejilla completa del día en modo «Seleccionar» |
| `VisorAcciones.dc.html` | El visor con «Mover», «Guardar en el móvil» y «Borrar», y la hoja «Mover» |
| `ColaSubidas.dc.html` | La hoja de la cola con el estado de cada elemento |
| `ElegirFotos2.dc.html` | Todo marcado, «Otras fechas», celda «+» y «Cambiar día o parada» |
| `RecuerdoMenu.dc.html` | El recuerdo con su menú, y «Añadir recuerdo» con miniaturas acumuladas |
| `Descartar.dc.html` | El diálogo de descartar, común a toda la app |
| `PublicarParada.dc.html` | La pantalla única por parada al publicar |
| `PreguntaPersonas.dc.html` | La hoja «¿Sale alguien en estas fotos?» |
| `PublicarFalta.dc.html` | El paso 3 con «Te falta: …» y los precios en la tarjeta |
| `Publicar4Previa.dc.html` | El paso 4 con la vista previa real y «Enviar a revisión» |
| `PlanUsar.dc.html` | La ficha del plan con el pie «Usar este plan», el marcador guardado y el aviso «Añadida al día 2 · Ver» |
| `UsarPlan.dc.html` | «¿Cuándo empiezas?»: viaje nuevo con fecha por defecto y viajes existentes como opción secundaria. Sustituye a `AdaptarPlanGratis` |
| `CorregirUnico.dc.html` | La pantalla única de corrección con los puntos «Hecho» |

Los bocetos de la 6a que se sustituyen dejan de usarse en `comparar.json`: `EditarMediaParada`, `ElegirFotosPublicar` y `Publicar4`.

## 8. Cuándo está hecha

- **Cada bloque cumple lo que dice el §2 en el móvil,** con su prueba en Maestro donde haya flujo. Además:
  - Añadir una foto desde la parada: 3 toques.
  - Publicar el caso del estudio (3 paradas, 2 fotos cada una, una con personas): 20 toques o menos, contados en Maestro.
  - Salir con la red cortada a mitad de subir 10 fotos y volver: la cola termina sola o dice qué falta.
  - Volver atrás en cada pantalla con trabajo sin guardar pregunta antes de descartar.
  - Publicar no deja pasar una foto elegida sin pasar por la pregunta de personas.
- **Se cierran a la vez las pruebas pendientes de la 6a:**
  - criterios 2–15 en el móvil;
  - vídeo de 4K generado;
  - descargar de R2 el vídeo publicado y comprobar que no lleva ubicación;
  - texto de Teotihuacán;
  - `revisores.yml` en staging.
- **La etiqueta `v0.7.0` sale al final de la 6c,** con las dos fases juntas y siempre con el sí del usuario. Antes van la prueba rápida en staging y `revisores.yml` contra producción.

## 9. Lo que queda al constructor

- El orden de las tareas dentro de cada bloque y cómo partirlas.
- Los nombres de los componentes y los hooks.
- El retardo exacto del autoguardado.
- El formato interno de la cola, siempre que siga el modelo de `gastos/offline`.
- Si `private` se calcula en la consulta o con una vista.
