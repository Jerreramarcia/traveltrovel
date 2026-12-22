# TravelTrovel

Monorepo de la app de viajes: app Expo, API Hono en Cloudflare Workers y paquetes compartidos. El nombre TravelTrovel es **provisional**.

Diseño y decisiones en `docs/` (spec en `docs/superpowers/specs/`, ADR en `docs/adr/`).

## Requisitos

- Node 24 (ver `.nvmrc`)
- pnpm (versión fijada en `packageManager`)
- Docker (Postgres local para los tests de integración)

## Scripts de la raíz

| Script                    | Qué hace                                                     |
| ------------------------- | ------------------------------------------------------------ |
| `pnpm lint`               | ESLint en todos los paquetes (`turbo run lint`)              |
| `pnpm typecheck`          | Comprobación de tipos (`turbo run typecheck`)                |
| `pnpm test`               | Tests unitarios (`turbo run test`)                           |
| `pnpm test:int`           | Tests de integración, necesitan `DATABASE_URL`               |
| `pnpm build`              | Bundles: Worker (`wrangler --dry-run`) y app (`expo export`) |
| `pnpm boundaries`         | Comprueba las fronteras entre capas y módulos                |
| `pnpm contracts:generate` | Regenera el contrato OpenAPI y los tipos del cliente         |
| `pnpm format:check`       | Comprueba el formato con Prettier (`pnpm format` lo aplica)  |

Script del paquete de la API (no corre en el CI):

| Script                                  | Qué hace                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @app/api smoke:geocoder` | Una búsqueda contra Nominatim real (`GEOCODER_URL`); falla si no hay resultados. Una sola llamada: no lo lances en bucle (ADR 0004) |

## Arrancar en local

1. Instala dependencias: `pnpm install`.
2. Postgres 18 (la misma versión que Neon):

   ```sh
   docker compose up -d --wait
   export DATABASE_URL=postgres://app:app@localhost:5432/app
   pnpm --filter @app/api db:migrate
   ```

   Si vienes de una versión anterior del compose (Postgres 17), recrea el volumen: `docker compose down -v`.

3. API: crea `apps/api/.dev.vars` a partir de `apps/api/.env.example` (no se commitea) y arranca Wrangler:

   ```sh
   pnpm --filter @app/api exec wrangler dev
   ```

   En `.dev.vars` van, además de `DATABASE_URL`, las líneas de identidad (ver `.env.example`):

   ```
   AUTH_ADMIN_EMAIL=<correo de la cuenta de servicio de Neon Auth>
   AUTH_ADMIN_PASSWORD=<su contraseña>
   AUTH_STATE_SECRET=<32 caracteres aleatorios o más, p. ej. `openssl rand -base64 32`>
   ```

4. App: crea `apps/mobile/.env.local` (no se commitea) con la URL de la API:

   ```
   EXPO_PUBLIC_API_URL=http://localhost:8787
   ```

   Después `pnpm --filter @app/mobile start` y abre la app en el simulador o en Expo Go.

### Probar en un móvil con Expo Go

El móvil no ve `localhost` del ordenador. Arranca la API escuchando en toda la red y usa la IP del ordenador en la LAN (mismo wifi):

```sh
pnpm --filter @app/api exec wrangler dev --ip 0.0.0.0
```

En `apps/mobile/.env.local`: `EXPO_PUBLIC_API_URL=http://<IP-LAN>:8787`. Reinicia Expo con `--clear` si cambias la variable. Para apuntar a staging, usa `EXPO_PUBLIC_APP_ENV=staging` y la URL de staging.

### Probar con dos personas (iPhone y Chrome contra staging)

Para probar invitaciones y roles hacen falta dos sesiones a la vez:

- La primera persona usa el iPhone con Expo Go.
- La segunda abre la app en Chrome con `pnpm --filter @app/mobile web` (`expo start --web`, origen `http://localhost:8081`).

Ambas apuntan a la API de staging (`EXPO_PUBLIC_API_URL` y `EXPO_PUBLIC_APP_ENV=staging` en `apps/mobile/.env.local`). La API de staging admite CORS solo para `http://localhost:8081` (variable `CORS_ORIGINS`); en producción no hay CORS y la config no carga si se define. En web la sesión vive en memoria y se pierde al recargar la página: hay que volver a entrar.

### Maqueta y comparador de bocetos (solo desarrollo, fase 2b)

La app arranca también en web (`react-native-web`), con un servidor falso y datos de ejemplo, para ver cada pantalla en Chrome sin API ni cuenta. Todo su código vive en `apps/mobile/src/maqueta/` y solo se carga con `EXPO_PUBLIC_MAQUETA=1`; el bundle de producción no lo contiene.

```sh
pnpm --filter @app/mobile maqueta
```

Abre http://localhost:8081 con la sesión iniciada. Parámetros solo de la maqueta, en la URL: `?ancho=390` (ancho de móvil), `?sesion=no`, `?terminos=pendientes`, `?viajes=no` (lista vacía), `?error=servidor` o `?error=red`, `?ubicacion=denegada`.

Con la maqueta arrancada, `comparar` captura cada boceto (`disenos/*.dc.html`) y su pantalla con Chrome headless y los pone lado a lado en `apps/mobile/.comparar/index.html` (ignorado por git):

```sh
pnpm --filter @app/mobile comparar                     # todas las pantallas
pnpm --filter @app/mobile comparar entrar mis-viajes   # solo esos ids
```

Los ids están en `apps/mobile/comparar.json`. Para comprobar que la maqueta no se cuela en producción: `pnpm build && pnpm --filter @app/mobile check:maqueta` (también corre en el CI).

## Cómo se despliega

Todo pasa por GitHub Actions (`.github/workflows/`):

- **CI** (`ci.yml`): en cada PR y en cada push a `main`.
- **Staging**: cuando el CI de `main` termina en verde, `deploy.yml` migra la base de datos de staging, despliega el Worker (`wrangler deploy --env staging`) y hace una prueba de humo contra `/v1/sistema/estado`.
- **Producción**: al hacer push de una etiqueta `v*` (por ejemplo `v0.1.0`) sobre un commit que ya está en `main`. Mismo proceso contra producción.

Configuración necesaria en GitHub (sus valores no están en el repo):

| Tipo     | Nombre                                  | Dónde                            |
| -------- | --------------------------------------- | -------------------------------- |
| Secreto  | `CLOUDFLARE_API_TOKEN`                  | repositorio                      |
| Secreto  | `CLOUDFLARE_ACCOUNT_ID`                 | repositorio                      |
| Secreto  | `DATABASE_URL_STAGING`                  | entorno `staging`/repositorio    |
| Secreto  | `DATABASE_URL_PRODUCTION`               | entorno `production`/repositorio |
| Variable | `STAGING_API_URL`, `PRODUCTION_API_URL` | repositorio                      |

`DATABASE_URL_STAGING` y `DATABASE_URL_PRODUCTION` son la URL **directa** (sin pooler) de Neon y solo se usan para las migraciones. Los secretos del propio Worker (`DATABASE_URL`, que es la URL **con pooler**, y `SENTRY_DSN`) se cargan una vez con `pnpm --filter @app/api exec wrangler secret put <NOMBRE> --env staging` (y `--env production`). La URL del Worker va **sin** `channel_binding=require` (en Workers postgres.js no puede hacer channel binding y falla con `CHANNEL_BINDING_REQUIRED`); `sslmode=require` se mantiene. Ejemplo sin mostrar el valor: `neon connection-string staging --pooled --ssl require | sed -E 's/channel_binding=[^&]*&?//; s/[?&]$//' | pnpm --filter @app/api exec wrangler secret put DATABASE_URL --env staging`.

Secretos de identidad del Worker (fase 1), en `staging` y en `production`:

- `AUTH_ADMIN_EMAIL` y `AUTH_ADMIN_PASSWORD`: la cuenta de servicio de Neon Auth con rol `admin` (ADR 0003).
- `AUTH_STATE_SECRET`: clave HMAC que firma el `state` de la vuelta de Google. Sin ella la API responde 500 en todas las rutas.

Los tres se preparan de una vez, sin mostrar ningún valor, con `node scripts/setup-auth-secrets.mjs <staging|production> <correo-de-servicio>`: da de alta la cuenta de servicio con una contraseña aleatoria, le asigna el rol `admin` y carga los secretos en el Worker. Para rotar solo `AUTH_STATE_SECRET`: `node scripts/set-auth-state-secret.mjs <staging|production>`.

Secretos del CI para el contrato de `NeonAuthProvider` (job `auth-contract`, rama `ci-auth` de Neon): `NEON_AUTH_URL_CI`, `NEON_AUTH_JWKS_URL_CI` y `DATABASE_URL_CI_AUTH`. Se cargan con `node scripts/setup-auth-secrets.mjs ci`. Sin ellos el job falla en las PRs del propio repo.

Búsqueda de sitios (fase 2, ADR 0004):

- `GEOCODER_URL`: URL https de Nominatim (`https://nominatim.openstreetmap.org`, sin cuenta ni clave). Es una variable de `apps/api/wrangler.jsonc`, no un secreto: no va en `.dev.vars` ni se carga con `wrangler secret`. Para otra instancia, cámbiala en `wrangler.jsonc`.
- Binding `RATE_LIMIT_30` (30 peticiones por minuto): límite por persona de `buscar`, `inverso` y `enlace`. Está en `wrangler.jsonc`, en los tres entornos, y no necesita ninguna acción.
- Binding `RATE_LIMIT_GEOCODER` (10 por 10 s, clave global fija): tope de todo el servicio hacia Nominatim, para cumplir su política de ~1 petición por segundo. También en `wrangler.jsonc`, en los tres entornos (namespace 1004, 2004 y 3004); sin él, la API no arranca la petición.

Acción del usuario: configura el entorno `production` de GitHub con revisores obligatorios (Settings > Environments). Cualquiera con permiso de escritura puede subir una etiqueta `v*`, y eso despliega a producción.

### Builds de la app (EAS)

Los perfiles están en `apps/mobile/eas.json`: `development`, `staging` y `production`. Para un APK de Android contra staging:

```sh
cd apps/mobile
eas build --profile staging --platform android
```

Los flujos de Maestro de `apps/mobile/e2e/` se ejecutan a mano contra un dispositivo y no corren en el CI: `maestro test apps/mobile/e2e/pestanas.yaml` y, con un usuario de staging ya verificado, `maestro test -e EMAIL=<correo> -e PASSWORD=<contraseña> apps/mobile/e2e/cuenta.yaml`. El de la fase 2 (crear viaje, añadir parada, archivar y reabrir) se ejecuta igual con `apps/mobile/e2e/viajes.yaml`.

El estado de la fase en curso (fase 2b, «Retoque visual») está en `docs/fases/fase-2b-checklist.md`. La anterior (fase 2, «Mis viajes») está en `docs/fases/fase-2-checklist.md`.
