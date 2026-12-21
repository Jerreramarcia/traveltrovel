# Fase 2 · Mis viajes: diseño

Fecha: 2026-12-20. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7.4, §7.8, §7.9, §7.11, §8.3, §9 y §10). Ese documento sigue siendo la fuente de verdad. Este fija solo las decisiones abiertas de la fase 2.

## 1. Intención

Una persona crea un viaje, propio o ya hecho, le pone itinerario día a día y, durante el viaje, la app le dice qué toca ahora y qué viene después, con la hora local del destino aunque su teléfono esté en otra zona.

Es la base de las fases siguientes: el grupo (3), los gastos (4) y la cartera y las fotos (5) se cuelgan de un viaje.

Todo lo externo (buscar sitios, calcular traslados, leer enlaces de mapas) va detrás de un puerto con un adaptador intercambiable. Decisión del usuario: «crear el adaptador para que en cualquier caso podamos cambiar». Cambiar de servicio toca un adaptador de la API y nada más; la app no se entera.

## 2. Objetivos

Bocetos: 1–3, 16–17, 20, 40, 44, 52, 69, 71, 76, 78, 96, 106–107, 142–143, más 53–54 y 98 (estados genéricos) y 64 y 90 (permiso de ubicación), que se construyen aquí porque esta es la primera fase que los necesita.

- **Mis viajes** (16, 40): lista con las pestañas Todos, Próximos y Pasados, y una sección Archivados. Cada tarjeta muestra nombre, fechas y estado (Próximo con «Faltan N días», En curso con «Día N de M», Pasado). Pantalla de primera vez si no hay viajes, con «Añadir un viaje» como única acción activa.
- **Nuevo viaje** (17): solo la opción «Añadir mi propio viaje». «Planificar un viaje nuevo» (fase 7) y «Usar el plan de otro viajero» (fase 6) no se muestran.
- **Crear y editar viaje**: nombre, destino (buscado con el puerto de sitios) y fechas de inicio y fin. La zona horaria se deduce de las coordenadas del destino y no se pide. Se pueden crear viajes pasados.
- **Ficha del viaje** (44): nombre, destino, fechas y noches, estado; Editar; Archivar; Eliminar. Sin la sección de viajeros ni «Salir del viaje» (fase 3).
- **Archivar** (69, 76): el viaje pasa a Archivados; pantalla de éxito con «Deshacer» (reabre). Desde Archivados se puede reabrir. El boceto 69 menciona deudas y «Publicar»: no aplica hasta las fases 4 y 6.
- **Eliminar** (71, 78): confirmación con casilla «Entiendo que no se puede recuperar»; borrado real del viaje y sus paradas. Pantalla de éxito sin «Ver planes comprados» (fase 9).
- **Itinerario** (52, 96): una pestaña por día, de la fecha de inicio a la de fin. Cada parada tiene un sitio y, opcionales: hora de inicio (hora local del destino), duración, coste aproximado (`Money`, por defecto en la moneda del perfil) y notas. Las paradas de un día se reordenan arrastrando y se pueden mover a otro día. Vista de lectura (96) y vista de edición (52).
- **Añadir sitio** (20, 106, 107): tres formas, con el día y la hora a los que se añade:
  - buscar por nombre o dirección, con sugerencias mientras se escribe;
  - elegir en el mapa moviendo un pin; la API pone nombre y dirección al punto;
  - pegar una dirección escrita o un enlace de Google Maps o Apple Maps.
- **Tarjeta de parada** (1): nombre, hora, duración, coste, notas, traslado desde la parada anterior y «Abrir en Mapas». Sin fotos, consejos ni reservar (fases 5 y 6).
- **Timeline del día** (2, 142, 143): paradas del día en orden con, entre cada dos, el traslado estimado («≈ 1,2 km · 15 min a pie») y, al final, el coste aproximado del día.
- **Hoy** (3): solo con el viaje En curso. «Ahora» y «Después» según la hora local del destino; «Sal en X min para llegar a las HH:MM» para la siguiente parada con hora; «Abrir en Mapas»; «Saltar» marca la parada como hecha por hoy (solo en el dispositivo).
- **Permiso de ubicación** (64, 90): Hoy lo pide para calcular «Sal en X min» desde la posición real, y el mapa para centrarse en la persona. Si se deniega, Hoy calcula desde la parada anterior y el mapa se centra en el destino; la pantalla 90 explica cómo activarlo en Ajustes.
- **Estados genéricos** (53, 54, 98): error, éxito, cargando y sin conexión, reutilizables.
- **RGPD**: la descarga de datos incluye los viajes y paradas de la persona; borrar la cuenta borra los viajes que creó.

## 3. No-objetivos de la fase 2

- Viajeros, invitar, roles y salir del viaje (fase 3). En esta fase un viaje tiene un único dueño.
- Gastos, saldos y deudas (fase 4). Fotos, reservas, «Reserva guardada», cartera y modo sin conexión (fase 5).
- Planes: usar el plan de otro, «Plan probado», consejos del creador, publicar, enlaces de afiliado (fase 6). Planificar con presupuesto (fase 7).
- Clima, «Plan B» y reajustar el día automáticamente.
- Rutas reales y transporte público: los traslados son estimaciones en línea recta (ver 7.3).
- Varias zonas horarias en un viaje: un viaje tiene una sola, la del destino (spec §7.8).
- Importar un viaje desde las fotos («Importado desde tus fotos», boceto 16).
- Traducción de los nombres de sitios al español: Photon no ofrece español (ver 7.3).

## 4. Anti-objetivos

- Que la app, o cualquier código fuera de un adaptador, conozca Photon u otro proveedor.
- Que «Ahora», «Hoy» o el estado del viaje dependan de la zona horaria del teléfono en vez de la del destino.
- Que la ubicación de la persona se guarde o llegue a los logs o a Sentry. Se usa en la petición y se olvida.
- Que cambiar las fechas borre paradas sin avisar.
- Que alguien vea o toque un viaje que no es suyo. La decisión de acceso se toma en los casos de uso (spec §7.11).
- Que un uso intensivo nuestro haga que Photon nos corte el servicio.
  - *Nota (2026-12-21):* el proveedor pasó a ser Nominatim; ver «Cambio a Nominatim» en `docs/adr/0004-lugares-photon-y-traslados.md`.

## 5. Restricciones

- Coste cero y **sin pasos del usuario** (decisión del usuario): ningún proveedor que pida cuenta, clave o tarjeta.
- Workers Free: 10 ms de procesador por petición y tamaño de script limitado (3 MB comprimido); cualquier librería que se añada a la API tiene que caber.
- iPhone con Expo Go: toda librería nativa de la app tiene que estar incluida en Expo Go SDK 58.
- Android solo con APK y sin dispositivo físico.

## 6. Enfoques

**Traslados entre paradas** (decisión del usuario: adaptador intercambiable; primer adaptador, el recomendado):
- **Elegido: estimación propia por distancia en línea recta**, gratis y sin dependencias, detrás del puerto de traslados. Permite que Hoy diga cuándo salir. Es aproximada; la ruta exacta, en «Abrir en Mapas».
- Descartado por ahora: sin traslados (Hoy no podría avisar de cuándo salir).
- Descartado por ahora: OpenRouteService (tiempos reales a pie y en coche, sin transporte público; exige cuenta y clave). Cabe como adaptador futuro.

**Buscar sitios** (decisión del usuario: «el que no requiera de pasos míos»):
- **Elegido: Photon** (`photon.komoot.io`, datos de OpenStreetMap): gratis, sin cuenta ni clave, sugiere mientras se escribe. Peor que Google en comercios pequeños; servicio público sin garantía, de uso justo.
- Descartado: Nominatim (su política prohíbe autocompletar y limita a 1 petición por segundo en total).
  - *Nota (2026-12-21):* Photon rechaza las conexiones desde Cloudflare Workers, así que se adoptó Nominatim cumpliendo esa política (búsqueda al pulsar, límite global y caché); ver `docs/adr/0004-lugares-photon-y-traslados.md`.
- Descartado: Google Places y Mapbox (tarjeta o cuenta nueva).

**Zona horaria del destino**: librería de búsqueda por coordenadas dentro de la API (sin proveedor). Descartado un servicio externo de zonas horarias: no hace falta.

## 7. Cómo se construye

### 7.1 Quién habla con quién

```
App ──Bearer JWT──▶ API /v1/viajes/*  ──(interfaz pública)──▶ lugares
App ──Bearer JWT──▶ API /v1/lugares/* ──Geocoding──▶ Photon
                                      ──TravelTimeEstimator──▶ línea recta (en proceso)
                                      ──MapLinkResolver──▶ enlaces de Google/Apple Maps (+ Geocoding si hace falta)
                                      ──TimeZoneLookup──▶ librería local
```

Se siguen las reglas del spec §7.5 y §7.6: `viajes` no importa nada interno de `lugares`; usa su interfaz pública (`modules/lugares/index.ts`).

### 7.2 Módulo `viajes`

**Datos** (esquema `viajes`; nombres exactos en el plan):
- `trips`:
  - `id` UUID v7 (lo puede generar la app, spec §7.8);
  - `owner_profile_id` (perfil dueño);
  - `name`;
  - destino: `destination_name`, `destination_lat`, `destination_lng`;
  - `time_zone` IANA (deducida del destino);
  - `start_date` y `end_date`, fechas locales del destino sin hora;
  - `archived_at` nullable;
  - fechas de creación y actualización.
- `stops`:
  - `id` UUID v7, `trip_id` con borrado en cascada;
  - `day_number` (1..N) y `position` dentro del día;
  - sitio copiado en la parada: `place_name`, `place_address`, `lat`, `lng`, `place_source` (`search`, `map`, `link`) y `place_ref` opcional del proveedor;
  - `start_time` nullable, hora local del destino sin fecha;
  - `duration_minutes` nullable;
  - coste aproximado nullable: `estimated_cost_minor` (entero, unidades menores) más `estimated_cost_currency` (ISO 4217); los dos o ninguno;
  - `notes` nullable;
  - traslado desde la parada anterior del mismo día, guardado: `travel_distance_m`, `travel_minutes`, `travel_mode` y `travel_estimator`; null en la primera parada del día;
  - fechas.

**Reglas de dominio**:
- `start_date ≤ end_date`; un viaje dura como mucho 90 días. N = días entre las dos fechas + 1.
- Estado, calculado con el reloj en la zona del viaje: Próximo (hoy < inicio), En curso (inicio ≤ hoy ≤ fin), Pasado (hoy > fin). Archivado es aparte y no cambia el estado.
- **Acortar fechas**: si algún día que desaparecería tiene paradas, el cambio se rechaza con un error que dice qué días son (`TRIP_DAYS_HAVE_STOPS`). Alargar o mover el viaje sin perder días no toca las paradas: el día N sigue siendo el día N.
- Cambiar el destino recalcula la zona horaria; las horas de las paradas siguen siendo horas locales.
- **Orden de las paradas** (decisión del usuario): dentro de un día, las horas van siempre en orden creciente.
  - Arrastrar decide el orden. Si una parada con hora cae donde su hora ya no encaja (antes de una hora menor o después de una mayor), **se le quita la hora** y se queda donde se soltó, a la espera de que se le ponga otra. Si encaja, la conserva.
  - Poner o cambiar la hora de una parada la coloca sola en su sitio entre las que tienen hora.
  - Las paradas sin hora se quedan donde se pusieron.
- Al crear, mover, reordenar o cambiar el sitio de paradas se recalculan, en el mismo caso de uso, los traslados del día o días afectados con el puerto de traslados de `lugares`.
- Acceso: cada caso de uso comprueba que el viaje pertenece a la persona con una función `canAccessTrip` (o equivalente) que la fase 3 ampliará a los miembros. Un viaje ajeno responde 404, igual que uno que no existe.
- Eliminar es borrado real (viaje y paradas).

**RGPD**: `viajes` aporta su sección al registro de la descarga de datos de `perfil` y se suscribe a `identidad.AccountDeleted` para borrar los viajes del `profileId`.

### 7.3 Módulo `lugares`

Sin tablas propias en esta fase: la parada guarda una copia del sitio, así que un sitio elegido no se vuelve a pedir al proveedor.

**Puertos** (firmas exactas en el plan):
- `Geocoding`: `search(query, near?, limit)` → sitios con nombre, dirección legible, coordenadas, tipo y referencia del proveedor; `reverse(lat, lng)` → el sitio o la dirección del punto.
- `TravelTimeEstimator`: `estimate(from, to)` → distancia en metros, minutos, modo y nombre del estimador.
- `MapLinkResolver`: `resolve(text)` → sitio o «no reconocido».
- `TimeZoneLookup`: `zoneAt(lat, lng)` → zona IANA.

**Adaptadores de esta fase**:
- **Photon** para `Geocoding`: `GET /api?q=…&lat=…&lon=…&limit=…&lang=…` y `GET /reverse?lat=…&lon=…`. Photon solo admite `lang` = `default`, `en`, `de` y `fr`: se usa `default` (nombre local). Se envía un `User-Agent` propio genérico de la app, sin datos de la persona. Timeout corto; si Photon falla, la API responde un error propio (`PLACES_UNAVAILABLE`) y la app ofrece reintentar o elegir en el mapa.
- **Línea recta** para `TravelTimeEstimator`: distancia de Haversine × 1,3 (factor de rodeo) a 4,8 km/h, a pie, redondeado a minutos y como mínimo 1. Siempre devuelve minutos; es la app la que, por encima de 3 km, muestra solo la distancia en el Timeline («≈ 5,4 km»). Hoy usa siempre los minutos. Factor, velocidad y umbral: valores del adaptador, ajustables.
- **Enlaces** para `MapLinkResolver`:
  - Google Maps: URLs con `@lat,lng`, `!3dlat!4dlng`, `?q=lat,lng` o `/place/<nombre>`; los enlaces cortos (`maps.app.goo.gl`, `goo.gl/maps`) se siguen por redirección, solo hacia dominios de Google, como máximo 3 saltos.
  - Apple Maps: `maps.apple.com` con `ll=`, `q=` o `address=`.
  - Si el enlace trae nombre o dirección pero no coordenadas, se busca con `Geocoding`. Si el texto no es un enlace, se trata como dirección y se busca.
  - Solo se siguen URLs de esa lista de dominios: nada de pedir URLs arbitrarias desde el Worker.
- **Librería local** para `TimeZoneLookup` (por ejemplo `@photostructure/tz-lookup`; se elige en el plan por tamaño).
- **En memoria** para tests, de `Geocoding` y `MapLinkResolver`. `Geocoding` y `TravelTimeEstimator` tienen batería de tests de contrato que pasa cualquier adaptador.

**Uso justo de Photon**: la app espera 300 ms tras la última tecla y al menos 3 caracteres antes de buscar; la API limita las búsquedas por persona (cifra y binding en el plan, siguiendo `RATE_LIMIT_*` de la fase 1) y responde 429 al pasarse.

**Atribución**: la licencia ODbL de OpenStreetMap exige mostrar «© OpenStreetMap» donde se ven resultados de búsqueda; además, «Búsqueda: Photon».

> **Actualización (2026-12-21):** el adaptador de `Geocoding` pasó de Photon a Nominatim porque Photon rechaza las conexiones desde Cloudflare Workers; la búsqueda ya no es al escribir, sino al pulsar «Buscar». Ver «Cambio a Nominatim» en `docs/adr/0004-lugares-photon-y-traslados.md`. El texto de arriba se conserva como histórico.

### 7.4 La app

- Pantallas: las de §2. Los bocetos cuentan flujos, no textos de relleno.
- Mapa con `react-native-maps` (Apple Maps en iOS, sin clave). Ubicación con `expo-location`. Reordenar arrastrando con una librería que funcione en Expo Go (se elige en el plan).
- La ubicación solo se pide cuando hace falta (al abrir Hoy o el mapa), nunca al arrancar.
- Hoy calcula «Ahora» y «Después» en la app con la hora actual convertida a la zona del viaje, que viene de la API. Para «Sal en X min» pide el traslado a la API desde la ubicación actual (o desde la parada anterior) hasta la siguiente parada con hora.
- «Abrir en Mapas» abre Apple Maps en iOS y Google Maps en Android con las coordenadas y el nombre de la parada.
- Formularios con react-hook-form y los esquemas zod del contrato, como en la fase 1.

### 7.5 Decisiones menores (tomadas por Claude, corregibles)

- Moneda por defecto del coste aproximado: la del perfil.
- Sin hora, una parada se ordena por su posición; Hoy la muestra en «Después» pero no calcula «Sal en» para ella.
- «Ahora» en Hoy: la parada con hora cuyo intervalo contiene la hora actual del destino. El intervalo va de su hora a su hora más la duración; sin duración, hasta la hora de la siguiente parada con hora (o el fin del día). Una parada sin hora nunca es «Ahora». Antes de la primera parada no hay «Ahora»: se muestra la siguiente.
- Traslado desde un punto cualquiera: `GET` de `lugares` con origen y destino en coordenadas, para «Sal en X min» desde la ubicación actual. No guarda nada.
- Coste del día: suma por moneda («≈ 86 € + ≈ 3.000 ¥»), sin convertir (no hay tipos de cambio hasta la fase 4).
- Reordenar y mover entre días: una sola operación atómica «mover parada» (parada, día de destino, posición) que aplica la regla del orden y recalcula los traslados de los días afectados.
- Crear con un `id` que ya existe: si es del mismo dueño, responde el viaje existente (idempotente, útil para reintentos y el futuro modo sin conexión); si no, `409 ID_CONFLICT` sin revelar nada más.
- «Saltar» en Hoy no se guarda en la API: es estado local del día.
- Viajes archivados: no aparecen en Todos, Próximos ni Pasados; solo en Archivados.
- Lista ordenada: En curso primero, luego Próximos por fecha de inicio ascendente, luego Pasados por fecha de fin descendente.

## 8. Criterios de aceptación

- Los flujos de §2 funcionan en el iPhone con Expo Go contra staging. Sin vídeo, como en la fase 1 (decisión del usuario).
- Tests de zona horaria con reloj fijo: un viaje a Tokio visto desde un reloj en `Europe/Madrid` muestra el estado y «Ahora» correctos, incluidos el cambio de día y un cambio de horario de verano.
- Tests de contrato de `Geocoding` y `TravelTimeEstimator` en verde con sus adaptadores. Photon se prueba con respuestas grabadas; un smoke test contra Photon real corre aparte y no bloquea el CI.
- Tests de `MapLinkResolver` con enlaces reales de Google Maps y Apple Maps de cada forma de §7.3, y con un dominio no permitido (rechazado).
- Tests de integración de `viajes` con Postgres real: crear, editar, acortar fechas con y sin paradas, reordenar, archivar, reabrir, eliminar, acceso ajeno (404).
- La descarga de datos incluye los viajes y paradas; borrar la cuenta borra los viajes (comprobado con SQL en staging).
- Ningún log contiene coordenadas de la ubicación de la persona.
- Desplegado en staging y producción (`v0.3.0`). Checklist aprobada por el usuario.

## 9. Lo que queda al constructor (el plan)

- Las firmas exactas de los puertos, los nombres de las rutas y de las columnas.
- La librería de zona horaria y la de arrastrar, comprobando tamaño (Workers) y compatibilidad (Expo Go).
- El límite de búsquedas por persona y su binding.
- La organización de las pantallas en Expo Router dentro de la pestaña Mis viajes.
- Cómo se graban y se reproducen las respuestas de Photon en los tests.
