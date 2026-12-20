# Fase 2 · Mis viajes: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-20-fase-2-mis-viajes-design.md`, §8). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

Por decisión del usuario, como en la fase 1, esta fase no lleva evidencias gráficas en el repositorio. Las grabaciones de la prueba en el iPhone se quedan en su dispositivo.

## Flujos en el iPhone

- [ ] Los flujos de §2 funcionan en el iPhone con Expo Go contra staging.
  - Pendiente de la prueba del usuario. Debe incluir:
    - crear, editar, archivar, reabrir y eliminar un viaje;
    - añadir sitios buscando, eligiendo en el mapa y pegando un enlace;
    - la tarjeta de parada, y reordenar y mover paradas entre días;
    - un viaje en otra zona horaria (por ejemplo Tokio);
    - «Hoy», con un viaje de prueba con fechas de hoy;
    - el permiso de ubicación, concedido y denegado.
- [ ] `Intl` y las zonas horarias en Hermes (iPhone).
  - Comprobar que la hora de un viaje en otra zona (Tokio, Nueva York) sale con su zona y no con la del móvil, y que el cambio de día en «Hoy» es el del destino. Viene de la revisión: Hermes puede resolver `Intl.DateTimeFormat` con `timeZone` distinto del de otros motores.
- [ ] Un enlace corto `maps.app.goo.gl` real en staging.
  - Pegar uno real en «Añadir sitio». Riesgo de la revisión: que Google redirija a `consent.google.com` desde el Worker y el enlace no se resuelva. Si ocurre, la app debe mostrar «No hemos reconocido ese enlace» y ofrecer ajustar en el mapa.
- [ ] Un vídeo de cada flujo en el repositorio.
  - No aplica: el usuario decidió no subir evidencias gráficas.

## Tests

- [x] Tests de zona horaria con reloj fijo (Tokio visto desde `Europe/Madrid`, cambio de día y horario de verano).
  - Incluidos en `pnpm test` del 2026-12-20 (ver el recuento).
- [x] Tests de contrato de `Geocoding` y `TravelTimeEstimator` en verde con sus adaptadores. El adaptador de búsqueda (Nominatim; Photon queda como alternativa) con respuestas de ejemplo.
  - `geocoding.contract.ts` y `travel-time-estimator.contract.ts`, en `apps/api/src/modules/lugares/application/`.
- [x] Tests de `MapLinkResolver` con enlaces reales de Google Maps y Apple Maps y con un dominio no permitido.
  - `apps/api/src/modules/lugares/infrastructure/map-links.test.ts`.
- [ ] Tests de integración de `viajes` con Postgres real (crear, editar, acortar fechas, reordenar, archivar, reabrir, eliminar, acceso ajeno).
  - Job `ci`: PENDIENTE de la PR (rellenar el enlace).
- [x] Ningún log contiene coordenadas de la ubicación de la persona.
  - Las coordenadas de la persona van en el cuerpo de un POST (`inverso`, `traslado`), nunca en la URL, porque Cloudflare registra la URL entera antes de que corra nuestro código. Como segunda capa, `redact.ts` en la API y `sentry-scrub.ts` en la app quitan la query y el fragmento de las URL. Detalle en el ADR 0004.
- [ ] Flujo de Maestro de viajes.
  - Escrito: `apps/mobile/e2e/viajes.yaml`. Las credenciales llegan por variables, nunca en el repo.
  - Ejecución: APLAZADA, como en las fases 0 y 1, porque no hay un Android físico.

### Recuento de `pnpm test` (raíz, 2026-12-20, tras la revisión final, en verde)

| Paquete | Tests |
| --- | --- |
| `@app/api` | 446 (46 archivos) |
| `@app/mobile` | 271 |
| `@app/contracts` | 52 |
| `@app/shared` | 32 |
| `@app/boundaries` | 17 |
| `@app/ui` | 6 |

Esos tests no incluyen los de integración (`pnpm test:int`, necesitan Postgres) ni el contrato de Neon Auth. `pnpm --filter @app/api test:int` contra un Postgres 18 local y desechable: 52 tests en verde (6 archivos), incluidos archivar y reabrir un viaje (`trip-use-cases.int.test.ts`).

### CI

- [ ] `ci` en verde en la PR: PENDIENTE (rellenar el enlace tras abrirla). `auth-contract` SÍ correrá: la rama toca `apps/api/src/modules/identidad/http/routes.test.ts`.

### Tamaño del bundle

- [x] `pnpm --filter @app/api build` (`wrangler deploy --dry-run --outdir dist`, sin desplegar): Total Upload 1931.68 KiB / gzip 396.90 KiB (2026-12-20).

### Geocodificador real

- [x] `pnpm --filter @app/api smoke:geocoder` contra `https://nominatim.openstreetmap.org`: 2 resultados (2026-12-21). Antes, `smoke:photon` contra `https://photon.komoot.io` daba 3 resultados desde un PC (2026-12-20), pero Photon rechaza las conexiones desde Cloudflare Workers (521): ver ADR 0004, «Cambio a Nominatim».
- [ ] Pendiente en staging tras desplegar: búsqueda, «Elegir en el mapa» y enlaces responden 200 desde el Worker.

## Borrado de cuenta (SQL en staging)

- [ ] Tras borrar una cuenta de prueba con viajes, no quedan filas en `viajes.trips` ni `viajes.stops` de ese perfil.
  - Pendiente: el usuario crea un viaje con paradas en una cuenta de prueba, la borra desde el iPhone y se comprueba con SQL en la rama `staging`.
- [x] La descarga de datos incluye los viajes y las paradas.
  - Cubierto por los tests de `perfil` en `pnpm test`.

## Despliegue

- [ ] Desplegado en staging (se despliega solo al mergear la PR).
- [ ] Etiqueta `v0.3.0` sobre `main`, con el sí del usuario.
- [ ] Desplegado en producción con `v0.3.0`, y prueba de humo de `/v1/sistema/estado`.

## Aprobación

- [ ] Checklist de aceptación aprobada por el usuario.
  - Aprobación: PENDIENTE (merge de la PR de cierre)
