# Fase 2 · Mis viajes: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-20-fase-2-mis-viajes-design.md`, §8). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

Por decisión del usuario, como en la fase 1, esta fase no lleva evidencias gráficas en el repositorio. Las grabaciones de la prueba en el iPhone se quedan en su dispositivo.

## Flujos en el iPhone

- [x] Los flujos de §2 funcionan en el iPhone con Expo Go contra staging.
  - El usuario lo probó el 2026-12-21 con la versión de staging que ya llevaba Nominatim (PR #11) y confirmó que funciona todo. La prueba cubría:
    - crear, editar, archivar, reabrir y eliminar un viaje;
    - añadir sitios buscando, eligiendo en el mapa y pegando un enlace;
    - la tarjeta de parada, y reordenar y mover paradas entre días;
    - un viaje en otra zona horaria (por ejemplo Tokio);
    - «Hoy», con un viaje de prueba con fechas de hoy;
    - el permiso de ubicación.
  - En la primera prueba (2026-12-21) la búsqueda fallaba en staging: Photon rechaza las conexiones desde Cloudflare Workers (521). Se cambió a Nominatim (PR #11, ADR 0004 «Cambio a Nominatim») y se repitió la prueba.
- [x] `Intl` y las zonas horarias en Hermes (iPhone).
  - Dentro de la prueba anterior: un viaje en otra zona horaria y «Hoy» con la hora del destino.
- [x] Un enlace corto `maps.app.goo.gl` real en staging.
  - Dentro de la prueba anterior (paso «pegar un enlace corto de Google Maps»).
- [ ] Un vídeo de cada flujo en el repositorio.
  - No aplica: el usuario decidió no subir evidencias gráficas.

## Tests

- [x] Tests de zona horaria con reloj fijo (Tokio visto desde `Europe/Madrid`, cambio de día y horario de verano).
  - Incluidos en `pnpm test` (ver el recuento).
- [x] Tests de contrato de `Geocoding` y `TravelTimeEstimator` en verde con sus adaptadores. El adaptador de búsqueda (Nominatim; Photon queda como alternativa) con respuestas de ejemplo.
  - `geocoding.contract.ts` y `travel-time-estimator.contract.ts`, en `apps/api/src/modules/lugares/application/`.
- [x] Tests de `MapLinkResolver` con enlaces reales de Google Maps y Apple Maps y con un dominio no permitido.
  - `apps/api/src/modules/lugares/infrastructure/map-links.test.ts`.
- [x] Tests de integración de `viajes` con Postgres real (crear, editar, acortar fechas, reordenar, archivar, reabrir, eliminar, acceso ajeno).
  - Job `ci` de la PR #10, en verde: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50691035037
- [x] Ningún log contiene coordenadas de la ubicación de la persona.
  - Las coordenadas de la persona van en el cuerpo de un POST (`inverso`, `traslado`), nunca en la URL, porque Cloudflare registra la URL entera antes de que corra nuestro código.
  - Como segunda capa, `redact.ts` en la API y `sentry-scrub.ts` en la app quitan la query y el fragmento de las URL.
  - El inverso nunca se guarda en caché.
  - Detalle en el ADR 0004.
- [ ] Flujo de Maestro de viajes.
  - Escrito: `apps/mobile/e2e/viajes.yaml`. Las credenciales llegan por variables, nunca en el repo.
  - Ejecución: APLAZADA, como en las fases 0 y 1, porque no hay un Android físico.

### Recuento de `pnpm test` (raíz, 2026-12-21, tras la PR #11, en verde)

| Paquete | Tests |
| --- | --- |
| `@app/api` | 479 |
| `@app/mobile` | 276 |
| `@app/contracts` | 52 |
| `@app/shared` | 32 |
| `@app/boundaries` | 17 |
| `@app/ui` | 6 |

Esos tests no incluyen los de integración (`pnpm test:int`, necesitan Postgres) ni el contrato de Neon Auth. `pnpm --filter @app/api test:int` contra un Postgres 18 local y desechable: 52 tests en verde (6 archivos), incluidos archivar y reabrir un viaje (`trip-use-cases.int.test.ts`).

### CI

- [x] `ci` en verde en la PR #10 (incluido `auth-contract`): https://github.com/Jerreramarcia/traveltrovel/actions/runs/50691035037
- [x] `ci` en verde en la PR #11 (Nominatim; `auth-contract` no aplica porque no toca `identidad`).

### Tamaño del bundle

- [x] `pnpm --filter @app/api build` (`wrangler deploy --dry-run --outdir dist`, sin desplegar): Total Upload 1937.95 KiB / gzip 398.69 KiB (2026-12-21). El límite del plan gratuito es de 3 MB comprimidos.

### Geocodificador real

- [x] `pnpm --filter @app/api smoke:geocoder` contra `https://nominatim.openstreetmap.org`: 2 resultados (2026-12-21).
  - Antes, `smoke:photon` contra `https://photon.komoot.io` daba 3 resultados desde un PC (2026-12-20), pero Photon rechaza las conexiones desde Cloudflare Workers (521): ver ADR 0004, «Cambio a Nominatim».
- [x] Desde Cloudflare: el adaptador real de Nominatim, ejecutado con `wrangler dev --remote` (sin desplegar), encuentra «Fushimi Inari» (伏見稲荷) y resuelve un punto de Kioto (京都市役所). Una búsqueda repetida sale de la Cache API sin volver a llamar a Nominatim.
- [x] En staging, la búsqueda, «Elegir en el mapa» y los enlaces funcionan desde el iPhone (prueba del usuario, 2026-12-21).

## Borrado de cuenta (SQL en staging)

- [x] Tras borrar una cuenta de prueba con viajes, no quedan filas en `viajes.trips` ni `viajes.stops` de ese perfil.
  - El usuario borró desde el iPhone una cuenta de staging con 1 viaje y 6 paradas (`deleted_at` 2026-12-21T00:25:31Z).
  - SQL en la rama `staging` después del borrado: 0 viajes y 0 paradas de esa cuenta, 0 viajes de cuentas borradas y 0 viajes huérfanos.
- [x] La descarga de datos incluye los viajes y las paradas.
  - Cubierto por los tests de `perfil` en `pnpm test`.

## Despliegue

- [x] Desplegado en staging al mergear las PR #10 (241f3fa) y #11 (2011a66): https://github.com/Jerreramarcia/traveltrovel/actions/runs/50699383339
- [x] Etiqueta `v0.3.0` sobre `main` (2011a66), con el sí del usuario (2026-12-21).
- [x] Desplegado en producción con `v0.3.0` (https://github.com/Jerreramarcia/traveltrovel/actions/runs/50700838334).
  - La prueba de humo de `/v1/sistema/estado` responde `{"status":"ok","environment":"production"}`.
  - La rama `production` de Neon tiene `viajes.trips` y `viajes.stops`.

## Aprobación

- [ ] Checklist de aceptación aprobada por el usuario.
  - Aprobación: PENDIENTE (merge de la PR de cierre)
