# Auditoría de fricción UX: marketplace de planes (TravelTrovel, app móvil, rama fase-6a)

Solo lectura del código; no se ha ejecutado la app. Lo que depende del dispositivo va como "por confirmar en dispositivo".
Rutas relativas a `apps/mobile/src/features/` salvo que se indique. Gravedad: ALTA / MEDIA / BAJA.

## 0. Recuento de publicación

Escenario: 1 día, 3 paradas, 2 fotos por parada ya subidas al viaje y bien colocadas, 1 foto con personas, horas y precios ya vienen del viaje (mejor caso), desde Perfil.

| Tramo | Toques |
|---|---|
| Perfil: entrar a publicar | 1 |
| Paso 1, elegir viaje (preseleccionado): Continuar | 1 |
| Paso 2: resumen (1), categoría (1), "Añadir consejo" x3 (3), enfocar cada consejo (3), Continuar (1) | 9 |
| Paso 3, por parada: "Fotos y vídeo", "Añadir", 2 fotos, "Publicar 2 fotos", "Guardar álbum" = 6 (x3) | 18 |
| La foto con personas: insignia, "Guardar", pintar (1 gesto), "Guardar" (sustituye al toque de selección) | +3 |
| Paso 3: Continuar | 1 |
| Paso 4: casilla, "Publicar plan" | 2 |
| **Total** | **35 toques + escribir resumen (mín. 20 caracteres) y 3 consejos** |

- Pantallas: **9 distintas** (Elegir viaje, Detalles, Paradas, Álbum, Elegir fotos, Personas, Difuminar, Revisar, Enviado) y **unas 20 apariciones** contando idas y vueltas.
- Con consejo en cada parada: +9 (Editar, enfocar, Guardar parada). Si falta el precio: +9 más (Editar, chip, Guardar parada).
- El 60 % de los toques o más está en las fotos.

**Corrección a la premisa:** no hay una pregunta "¿hay personas?" por foto. La app no pregunta nada; el usuario tiene que pulsar por su cuenta una insignia en la foto (ver 1.1).

## 1. Fotos por parada, personas y difuminado

### 1.1 Marcar personas es opcional y casi invisible — ALTA
- Evidencia: `planes/publish/ChooseMediaScreen.tsx:268` insignia solo con icono "users" de 26 px (`:307 BADGE = 26`); una foto elegida entra con `people: "none"` (`album.ts`, `tripItem`). Subir desde la galería también la elige como "none" (`StopAlbumScreen.tsx:116-118`).
- Molesta: se puede publicar gente sin que la app lo haya preguntado; el rechazo llega después de la revisión (motivo "datos personales").
- Propuesta: antes de salir de "Elige qué se publica", una sola pregunta por lote: "¿Sale alguien en estas fotos?", marcando varias a la vez. Insignia con texto "¿Personas?".

### 1.2 El aviso de personas sale a quien ya dio permiso — ALTA
- Evidencia: `ChooseMediaScreen.tsx:79` `const asIs = items.filter((item) => item.people === "permission")` y `:200` pinta "N foto elegida tiene personas. Difuminamos las caras o puedes quitarla."
- Molesta: tras declarar que tiene permiso, se le vuelve a reclamar. "Difuminamos las caras" suena automático y es un pincel manual.
- Propuesta: quitar el aviso para "permiso", o dejar una nota neutra "Publicas N con permiso". Texto: "Puedes difuminar las caras o quitar la foto".

### 1.3 "Publicar 2 fotos" no publica — ALTA
- Evidencia: `ChooseMediaScreen.tsx:165-169` `label={count}` y `onPress` solo guarda y hace `router.dismissTo(albumHref)`. Con nada elegido dice "Publicar 0 fotos".
- Molesta: el usuario cree que publica el plan, o teme pulsarlo.
- Propuesta: "Usar 2 fotos" / "Listo (2)".

### 1.4 Dos pantallas por parada que hacen casi lo mismo — ALTA
- Evidencia: Álbum (`StopAlbumScreen.tsx:240-257`) tiene la tesela "Añadir" (abre elegir del viaje) y debajo el botón "Añadir fotos" (abre la galería); termina en "Guardar álbum" (`:172`) aunque ya se autoguarda al salir (`useStopSelection.ts`).
- Molesta: "Añadir" y "Añadir fotos" parecen lo mismo; 6 toques y 3 cargas por parada para 2 fotos.
- Propuesta: fusionar en una pantalla por parada (rejilla con las del viaje marcables y una tesela "Desde la galería"), o ir directo a elegir si el álbum está vacío. Preseleccionar las fotos del viaje de esa parada. Botón "Siguiente parada".

### 1.5 No se puede ver una foto en grande antes de publicarla — ALTA
- Evidencia: `ChooseMediaScreen.tsx:246` `<MediaTile item={view} onPress={() => undefined}` (igual en el álbum). Tocar solo marca o reordena.
- Molesta: en una miniatura de un tercio de pantalla no se ve si sale alguien ni cuál es la buena.
- Propuesta: pulsación larga o botón "ampliar" que abra el visor.

### 1.6 Subida sin progreso y fallos sin reintento — ALTA
- Evidencia: `StopAlbumScreen.tsx:116-119` bucle secuencial donde `failed = uploadError(...)` se sobrescribe; `:292` solo "Subiendo fotos…". El vídeo tiene "Reintentar el vídeo"; las fotos no. Atrás sigue activo.
- Molesta: con datos móviles no sabe si avanza, cuántas fallaron ni cuáles; hay que volver a buscarlas.
- Propuesta: "Subiendo 3 de 8", teselas con estado, "Reintentar las 2 que fallaron".

### 1.7 No se dice que subir desde la galería añade la foto al álbum del viaje — MEDIA
- Evidencia: `StopAlbumScreen.tsx:118` `uploadStopPhoto(tripId, asset, placement)`; el texto de límites solo habla de lo que se publica.
- Molesta: el grupo del viaje verá fotos que el usuario creía añadir solo al plan.
- Propuesta: "Las fotos nuevas también se guardan en el álbum del viaje".

### 1.8 Tras difuminar aparecen la original y la copia — MEDIA
- Evidencia: `ChooseMediaScreen.tsx:59-77` la original sigue en `fromTrip` (con "Ya difuminada") y la copia se añade en `extra`, al final. La copia elegida lleva la insignia de aviso "Personas".
- Molesta: parece una foto duplicada y que sigue habiendo un problema.
- Propuesta: mostrar una sola tesela por foto, con etiqueta "Difuminada" en tono correcto.

### 1.9 Pantalla de personas: botón ambiguo — BAJA
- Evidencia: `PeopleScreen.tsx:129` botón "Guardar"; con "Difuminar caras" (por defecto, `:50`) no guarda, abre el pincel (`:88 router.replace`).
- Propuesta: el texto según la opción: "Difuminar", "Quitar foto", "Publicar con permiso".

### 1.10 Difuminar: atrás descarta los trazos sin avisar — ALTA
- Evidencia: `BlurScreen.tsx:105` `goBack` directo; los trazos viven en estado local. El gesto de volver está desactivado (`app/publicar/[planId]/difuminar/[mediaId].tsx:15`), pero la flecha y el atrás de Android no preguntan. Además se llega con `replace`, así que atrás salta a la rejilla, no a la pregunta.
- Propuesta: si hay trazos, "¿Descartar el difuminado?".

### 1.11 Difuminar: contornos encima, sin zoom y sin indicador al guardar — MEDIA
- Evidencia: `BlurScreen.tsx:306` un círculo con borde blanco por cada punto del arrastre; el resultado limpio solo en "Vista previa". No hay zoom ni desplazamiento. `:359` al guardar solo se desactiva el botón (renderizar y subir tarda).
- Molesta: caras pequeñas difíciles de acertar; tras un arrastre la zona puede quedar tapada de anillos; parece colgada al guardar. (Aspecto y precisión por confirmar en dispositivo.)
- Propuesta: borrar contornos al soltar, pellizcar para ampliar, `loading` en el botón, detección automática de caras como mejora.
- Bien: los tres tamaños son fichas con texto visibles, hay "Deshacer" por trazo y "Vista previa".

## 2. Borrador, detalles, paradas y envío

### 2.1 El autoguardado al salir puede fallar en silencio — ALTA
- Evidencia: `planes/publish/hooks.ts:156-167` `useSaveOnLeave` solo al desmontar y `void latest.current.save(patch)` ignora el resultado. No hay guardado mientras se escribe.
- Molesta: sin cobertura, volver atrás pierde resumen y consejos sin ningún aviso; si el sistema cierra la app, también.
- Propuesta: guardar con retardo mientras escribe, copia local del borrador y aviso "Sin guardar, reintentar".

### 2.2 Editor de parada: cerrar descarta todo sin preguntar — ALTA
- Evidencia: `StopEditor.tsx:52-57` `onRequestClose={onClose}` / `onBack={onClose}`; los cambios solo salen por "Guardar parada".
- Molesta: se pierde un "Qué hacer" de hasta 800 caracteres con un atrás.
- Propuesta: guardar al cerrar o pedir confirmación.

### 2.3 Los requisitos se descubren al final — ALTA
- Evidencia: `DetailsScreen.tsx:85` `next` no valida nada; los errores solo existen si llega `faltan` (`:81`) tras pulsar "Publicar plan" (`ReviewScreen.tsx:202`). El borrador nace con resumen, categorías y consejos vacíos (`apps/api/src/modules/planes/application/draft-use-cases.ts:318-328`). El mínimo del título (4) y "al menos una categoría" no se anuncian antes.
- Molesta: recorre 4 pasos, pulsa publicar y le devuelven al 2.
- Propuesta: validar en línea en cada paso y mostrar "Te falta: …" junto a Continuar.

### 2.4 Los errores no desaparecen al corregir y no llevan al sitio — MEDIA
- Evidencia: `DetailsScreen.tsx:81` `flagged` sale del parámetro de ruta, no del valor actual. `ReviewScreen.tsx:228` "Completar las paradas" va a la lista, sin abrir la parada ni su día. En Revisar la lista de faltas sale en el cuerpo, bajo la casilla, con el botón fijo abajo (visibilidad por confirmar en dispositivo).
- Propuesta: errores calculados del valor; cada falta pulsable que abra su campo o parada.

### 2.5 Tres consejos generales obligatorios, con 2 toques cada uno — MEDIA
- Evidencia: `DetailsScreen.tsx:275` `tips: [...details.tips, ""]` sin `autoFocus`.
- Propuesta: pintar ya 3 campos vacíos, o enfocar el nuevo; valorar bajar el mínimo a 1.

### 2.6 El consejo por parada parece obligatorio y no lo es — MEDIA
- Evidencia: `StopsScreen.tsx:235` "Falta tu consejo" usa el mismo estilo rojo (`noTip`) que las faltas que bloquean; arriba barra "Consejos añadidos 0 de 3" (`:164`). En Revisar: "puedes añadirlo después".
- Propuesta: tono neutro y "(opcional)".

### 2.7 Precio por parada sin valor por defecto ni edición en lote — MEDIA
- Evidencia: `StopsScreen.tsx:130-145` exige hora y nivel de precio; solo se ponen en un modal por parada (`apps/api/.../domain/draft.ts:150` sale del coste estimado, si lo hay).
- Molesta: en viajes sin costes, N veces abrir, elegir, guardar.
- Propuesta: fichas de precio en la propia tarjeta (como ya hace "Corregir plan") y "Aplicar a todas".
- Bien: el aviso de lo que falta por parada sí aparece ya en el paso 3.

### 2.8 Quitar parada o foto sin deshacer — BAJA
- Evidencia: `StopsScreen.tsx:325` `onRemove` (con confirmación, pero recuperar exige recargar todo); la X del álbum quita al instante.
- Propuesta: "Deshacer" temporal.

### 2.9 La "vista previa" no es una vista previa — ALTA
- Evidencia: `ReviewScreen.tsx:158-170` un degradado, el título y "Tú", bajo el título "Así lo verán los viajeros". Sin fotos, portada, resumen, paradas ni consejos.
- Molesta: publica sin revisar lo que publica, incluidas las fotos con personas.
- Propuesta: reutilizar la ficha del plan (`PlanScreen`) en modo vista previa, o al menos portada, tira de fotos e itinerario.

### 2.10 "Publicar plan" envía a revisión y el botón está apagado sin motivo — MEDIA
- Evidencia: `ReviewScreen.tsx:150-151` `disabled={!online || sending || !confirmed}`; subtítulo "publica cuando estés listo"; después "Plan enviado a revisión".
- Propuesta: "Enviar a revisión" y texto bajo el botón "Marca la casilla para enviar".

### 2.11 Botones sin indicador de carga; red poco explicada — MEDIA
- Evidencia: `DetailsScreen.tsx:119` `disabled={!online || sending}` (igual en Paradas, Difuminar, Revisar y Elegir viaje) aunque `Button` admite `loading` (`packages/ui/src/Button.tsx:31`). Todo el asistente exige red.
- Propuesta: usar `loading`; permitir editar textos sin red con cola.

### 2.12 El editor de parada es un Modal a pantalla completa — BAJA (por confirmar en dispositivo)
- Evidencia: `StopEditor.tsx:52` `<Modal visible animationType="slide">`; el `SafeAreaView` está en la raíz (`app/_layout.tsx`) y no cubre el Modal. En iPhone con muesca el botón volver podría quedar bajo la barra de estado.
- Propuesta: `SafeAreaView` dentro del Modal o ruta modal.

### 2.13 "Qué usaremos" parece una lista de casillas — MEDIA
- Evidencia: `ChooseTripScreen.tsx:183` `<CheckBoxMark checked large />` no interactivas, con borde verde; incluye "Gastos del viaje".
- Molesta: intenta desmarcar y no puede.
- Propuesta: lista con iconos informativos.

### 2.14 Paso 2 "Detalles y precio" sin precio que elegir — BAJA
- Evidencia: `DetailsScreen.tsx:146` ficha oscura "Gratis" con aspecto de opción seleccionada.
- Propuesta: "Detalles" y una línea de texto.

### 2.15 Publicar está escondido — MEDIA
- Evidencia: solo se llega desde `perfil/MyProfileScreen.tsx:89` y "Mis planes". No hay entrada desde el viaje (búsqueda de `"/publicar"` en `src/features`).
- Propuesta: "Publicar como plan" en la ficha del viaje, sobre todo al terminarlo. Además, tras "Añadir viaje" desde el paso 1 (`ChooseTripScreen.tsx:165`) no se ve retorno al asistente (por confirmar).

**Bien resuelto:** borrador retomable en el paso donde se quedó; "Guardar como borrador"; viaje preseleccionado; título prerrelleno; confirmación clara al recargar paradas; reordenar con acciones de accesibilidad; ofrece quitar las fotos desaparecidas y enviar; pantalla "Enviado" clara; aviso de privacidad de ubicación.

## 3. Corrección de un plan rechazado

### 3.1 Dos pantallas repiten la lista y "Reenviar" no reenvía — ALTA
- Evidencia: `planes/mine/RejectedScreen.tsx:38` "Corregir y reenviar" lleva a `FixPlanScreen`, que vuelve a listar lo mismo; `FixPlanScreen.tsx:147` "Reenviar a revisión" solo abre el paso 4, donde hay que marcar la casilla y pulsar "Publicar plan".
- Molesta: tres botones de "enviar" para un envío.
- Propuesta: una sola pantalla con las correcciones y la casilla; o llamar al botón "Revisar y enviar".

### 3.2 "Corregir" te suelta en el asistente lineal — ALTA
- Evidencia: `FixPlanScreen.tsx:124,190` `stopsHref` genérico: abre la lista de paradas en el día 1, no la parada marcada; desde ahí "Continuar" sigue al paso 4 en vez de volver a Corregir. No se marca qué está ya arreglado (salvo precios).
- Propuesta: abrir el editor de esa parada, volver a Corregir al guardar y poner "Hecho" en cada punto.
- Bien: los precios se corrigen en la misma pantalla; la nota del revisor y las miniaturas de fotos se muestran.

### 3.3 Nueva versión: las filas de parada crean versión sin avisar — MEDIA
- Evidencia: `planes/mine/NewVersionScreen.tsx:36-40,114` tocar cualquier parada llama a `newVersion()` y abre la lista general de paradas.
- Molesta: parece informativo ("ver parada") y crea un borrador; además no abre la parada tocada.
- Propuesta: botón explícito "Editar paradas".

**Bien resuelto:** "Mis planes" dice cuántas cosas hay que corregir; eliminar pide confirmación; la versión publicada sigue visible y se dice.

## 4. Consumo de planes

### 4.1 La ficha no refleja si el plan está guardado — ALTA
- Evidencia: `planes/PlanScreen.tsx:55,109,269` marcador y "Guardar en mis planes" siempre iguales; no se lee `plan.saved` (ninguna coincidencia de `saved` salvo miniaturas), aunque `guardados/hooks.ts` sí lo mantiene. La tarjeta de parada igual.
- Molesta: no sabe si ya lo guardó y no puede quitarlo desde ahí.
- Propuesta: marcador relleno/"Guardado" que alterna en el sitio.

### 4.2 Guardar saca a una pantalla completa — MEDIA
- Evidencia: `guardados/PlanSavedScreen.tsx:40,58` guarda al abrirse y muestra "Ver en Mis planes / Seguir explorando"; "Seguir explorando" va a Descubrir (`:95`), no a los resultados donde estaba.
- Propuesta: guardado en el sitio con aviso breve y "Añadir a lista"; la pantalla completa solo al volver de crear cuenta.

### 4.3 "Añadir a un viaje" es un enlace perdido a media ficha — ALTA
- Evidencia: `PlanScreen.tsx:229-235` texto verde tras "Qué incluye"; el botón fijo de abajo es solo guardar.
- Molesta: la acción principal del marketplace (usar el plan) hay que buscarla.
- Propuesta: pie con "Usar en un viaje" (principal) y marcador (secundario), como la tarjeta de parada.

### 4.4 "Añadir a mi día" te expulsa del plan sin confirmación — ALTA
- Evidencia: `planes/TripChoice.tsx:103-104` `router.dismissAll()` + `router.replace(/viajes/{id})`.
- Molesta: para añadir 3 paradas hay que volver a Descubrir, buscar el plan y la parada cada vez.
- Propuesta: cerrar la hoja, quedarse en la parada y mostrar "Añadida al día 2 · Ver". Recordar el último viaje y día.

### 4.5 Usar en viaje nuevo: botón apagado sin explicación — BAJA
- Evidencia: `planes/UsePlanScreen.tsx:100` `ready` exige `arrival !== ""`; el campo "Llegada" queda debajo de la lista.
- Propuesta: texto "Elige la fecha de llegada" o proponer una fecha.
- Bien: preselecciona el viaje que encaja, explica por qué un viaje no sirve, ofrece solo los días donde cabe y crea viaje nuevo en el mismo paso.

### 4.6 Guardado usa corazón en un sitio y marcador en otro — MEDIA
- Evidencia: `planes/PlanCard.tsx:134` `name="heart"` para quitar en Guardados; `PlanScreen.tsx:109` y `guardados/SavedParts.tsx` usan "bookmark".
- Propuesta: un solo icono.

### 4.7 Quitar de guardados es inmediato y sin deshacer — MEDIA
- Evidencia: `guardados/SavedScreen.tsx:218,264` `toggle.mutate(false)` / `remove.mutate(place.id)`; quitar un lugar también lo saca de sus listas (`guardados/hooks.ts`, comentario de `useDeleteSavedPlace`). Igual en `ListScreen.tsx:131,149`.
- Propuesta: "Deshacer" temporal; avisar si está en listas.

### 4.8 Un lugar guardado abre el plan entero, no el lugar — MEDIA
- Evidencia: `guardados/SavedScreen.tsx:261` y `ListScreen.tsx:145` `router.push(/planes/${place.planId})`.
- Propuesta: abrir `/planes/{planId}/parada/{stopId}` (si el dato del lugar trae la parada; por confirmar).

### 4.9 Meter algo en una lista solo se puede desde la lista — MEDIA
- Evidencia: `guardados/ListScreen.tsx:223` `Adder`: botones con todo lo guardado, sin búsqueda ni distinción entre plan y lugar. Desde el plan o "Plan guardado" no hay "Añadir a lista".
- Propuesta: "Añadir a lista" al guardar; en el selector, secciones y casillas.

### 4.10 Búsqueda y filtros — BAJA
- El contador muestra los cargados, no el total: `planes/SearchScreen.tsx:203` `count: plans.length`.
- La ficha "Filtros" (`:177`) solo existe cuando hay resultados; no en carga o error.
- "Quitar filtros" sin filtros borra el texto escrito (`:148`).
- Una sola categoría y duración; la categoría elegida en Descubrir se pierde al abrir Buscar (`DiscoverScreen.tsx:64` `resetSearch()`).
- Propuesta: total de la API o "20+", ficha Filtros siempre visible, texto "Borrar búsqueda", heredar categoría.
- Bien: búsqueda con retardo, filtros activos quitables, estado vacío con salida.

### 4.11 Galería: cabecera de lugar pulsable sin señal — BAJA
- Evidencia: `planes/PlanGalleryScreen.tsx:208` el `Pressable` envuelve el mismo contenido, sin flecha. En la galería de un lugar, el segundo toque en la miniatura abre el visor (no se descubre).
- Propuesta: chevron o "Ver". Zoom en el visor: no se ve en el código (por confirmar).

### 4.12 Invitado — BAJA
- Bien: se lee todo sin cuenta, el aviso es claro y tras crear cuenta se retoma la acción (`NeedAccountScreen.tsx`, `resumeHref`).
- "Publicar" no se retoma (decisión documentada en el código).
- `NeedAccountScreen.tsx:12,82` margen fijo de 171 px en una vista sin scroll: en pantallas pequeñas o con letra grande puede cortar la tarjeta (por confirmar en dispositivo).

## Prioridad sugerida
1. Personas y fotos: 1.1, 1.2, 1.3, 1.5.
2. Pérdida de trabajo: 2.1, 2.2, 1.10.
3. Menos pasos por parada: 1.4, 1.6.
4. Validación temprana y vista previa real: 2.3, 2.9.
5. Consumo: 4.1, 4.3, 4.4.
6. Rechazo: 3.1, 3.2.
