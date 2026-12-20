# ADR 0004 · Lugares: Photon y traslados en línea recta

- **Estado:** aceptado
- **Fecha:** 2026-12-20
- **Origen:** fase 2, «Mis viajes» (spec `docs/superpowers/specs/2026-12-20-fase-2-mis-viajes-design.md`, §7.3)

## Contexto

«Mis viajes» necesita buscar sitios, elegirlos en el mapa, pegar enlaces de mapas, calcular traslados entre paradas y saber la zona horaria de un destino. Todo debe costar cero hasta la beta, y el usuario decidió que el proveedor tiene que poder cambiarse sin tocar el resto de la API.

## Decisión

El módulo `lugares` (`apps/api/src/modules/lugares/`) define cuatro puertos en `application/ports.ts`. Cada uno tiene un adaptador de producción y, si hace falta, uno en memoria para los tests.

| Puerto | Adaptador | Detalle |
| --- | --- | --- |
| `Geocoding` | `PhotonGeocoding` (`infrastructure/photon/photon-geocoding.ts`) | Photon, de Komoot. Sin cuenta y sin clave. La URL va en `PHOTON_URL`. |
| `TravelTimeEstimator` | `StraightLineEstimator` (`infrastructure/straight-line-estimator.ts`) | Línea recta: Haversine × 1,3 a 4,8 km/h, a pie. Minutos hacia arriba y mínimo 1. |
| `MapLinkResolver` | `LinkMapResolver` (`infrastructure/map-links.ts`) | Enlaces de Google Maps y Apple Maps, y direcciones escritas. |
| `TimeZoneLookup` | `LocalTimeZoneLookup` (`infrastructure/tz-lookup.ts`) | `@photostructure/tz-lookup`, con datos locales y sin red. |

### Photon

- Uso justo: se envía un `User-Agent` propio (`TravelTrovel/<versión>`), hay un plazo de 4 s y un límite por persona de 30 peticiones por minuto. `buscar`, `inverso` y `enlace` comparten ese cupo (binding `RATE_LIMIT_30`, política `LUGARES_RATE_POLICIES.placesPerProfile`), porque las tres acaban en Photon.
- Atribución obligatoria, visible junto a los resultados en la app: «© OpenStreetMap · Búsqueda: Photon».
- Un fallo del proveedor lanza `PlacesUnavailableError`, que la API traduce a un error de «no disponible» y la app muestra como tal.
- `pnpm --filter @app/api smoke:photon` hace una búsqueda real y comprueba que hay resultados. No corre en el CI y no lo bloquea.

### Línea recta

Es una estimación, no una ruta. La app la presenta como aproximada (`≈`). Las calles no son una recta, y por eso se alarga la distancia aérea un 30 %.

### Enlaces de mapas (`MapLinkResolver`)

- Solo se lee lo que está en la lista de permitidos (`isAllowed`): `maps.app.goo.gl` y `maps.apple.com` completos, y `goo.gl`, `google.com`, `www.google.com` y `maps.google.com` solo bajo `/maps`. Siempre `https`, sin puerto ni credenciales.
- Solo los enlaces cortos de Google (`maps.app.goo.gl`, `goo.gl`) se piden con `fetch`, con `redirect: "manual"`, y se siguen **como mucho 3 redirecciones**. Cada salto tiene que estar también en la lista. Un destino de fuera se rechaza sin pedirlo, así que el Worker nunca pide URLs arbitrarias (SSRF).
- Si el enlace no trae nombre, se pide el nombre al `Geocoding` inverso. Si este falla, el punto sirve igual con sus coordenadas.

## Por qué

- **Coste cero:** Photon no pide cuenta ni clave, la línea recta no llama a nadie y la zona horaria se resuelve con datos locales.
- **Proveedor intercambiable:** decisión del usuario. Ningún módulo conoce a Photon; solo lo conoce la composición (`apps/api/src/main.ts`).
- **Riesgo asumido:** el servidor público de Photon es de uso justo y sin garantías. Si la beta lo supera, se cambia el adaptador (ver abajo) o se aloja una instancia propia y se apunta `PHOTON_URL` a ella.

## Cómo cambiar un adaptador

1. Escribe el adaptador nuevo en `infrastructure/`, que implemente el puerto.
2. Haz que pase la batería de contrato que ya existe, sin tocarla:
   - `Geocoding`: `application/geocoding.contract.ts` (`describeGeocodingContract`).
   - `TravelTimeEstimator`: `application/travel-time-estimator.contract.ts`.
3. Conéctalo en la composición (`apps/api/src/main.ts`) y expórtalo desde `lugares/index.ts`. Si necesita configuración nueva, añádela a `platform/config.ts` y a `wrangler.jsonc`.

Los tests de las rutas y de los demás módulos no cambian, porque trabajan contra el puerto.

## Privacidad

La ubicación de la persona se usa solo para esa petición: nunca se guarda ni se registra.

- **Ninguna coordenada de la persona va en una URL.** `POST /v1/lugares/inverso` y `POST /v1/lugares/traslado` llevan las coordenadas en el cuerpo JSON. El motivo: los registros de invocación de Cloudflare Workers guardan la URL de la petición, query incluida, antes de que corra nuestro código, y ni `redact.ts` ni Sentry pueden quitar lo que ya se escribió ahí. Las rutas son nuevas de la fase 2 (no estaban desplegadas), así que se pudo cambiar el método sin romper a nadie.
- `GET /v1/lugares/buscar` conserva su `lat`/`lng` opcional como sesgo de la búsqueda: la app solo envía ahí el destino del viaje, nunca la posición del teléfono. Si algún día se enviara la del teléfono, tendría que pasar también al cuerpo.
- La posición del teléfono se redondea a 3 decimales (unos 110 m) antes de usarla: en «Hoy» (`useDeviceLocation`) y al centrar «Elegir en el mapa».
- **Segunda capa (API):** `apps/api/src/platform/redact.ts` quita de cualquier URL su query y su fragmento (`?…` y `#…`) antes de que lleguen a los logs o a Sentry.
- **Segunda capa (app):** `apps/mobile/src/lib/sentry-scrub.ts` hace lo mismo con la URL de las migas de pan de Sentry y descarta `http.query` y `http.fragment`.
- El cuerpo de las peticiones no se registra ni se envía a Sentry, y `traslado` no guarda nada ni lleva cupo propio.
- La app pide el permiso de ubicación con una explicación previa, solo mientras está abierta, y funciona sin él.

## Respaldo de «Elegir en el mapa»

`POST /v1/lugares/inverso` nunca falla por falta de datos: si Photon no responde (`PlacesUnavailableError`) o no conoce nada en el punto, devuelve un sitio con las coordenadas como nombre (`placeAtPoint`, el mismo formato que usa `LinkMapResolver` en los enlaces) y `source: "map"`. Así el mapa sirve de respaldo cuando la búsqueda no funciona (spec §7.3). El 429 del cupo se mantiene.
