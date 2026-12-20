# ADR 0003 · Autenticación con Neon Auth a través de la API

- **Estado:** aceptado
- **Fecha:** 2026-12-19
- **Origen:** prueba de concepto de la tarea 1 de la fase 1 (spec `docs/superpowers/specs/2026-12-19-fase-1-cuenta-design.md`, §6 y §7.1)

## Contexto

La fase 1 necesita cuentas con correo y contraseña, verificación del correo, recuperación de la contraseña y entrada con Google. Todo debe costar cero hasta la beta y quedar desacoplado: el proveedor de identidad se tiene que poder cambiar sin tocar los módulos.

El spec planteaba dos enfoques:

- **A. Neon Auth (Managed Better Auth)**, siempre detrás de nuestra API. La app nunca habla con Neon.
- **B. Better Auth dentro de la API**, con tablas propias en Postgres.

Neon Auth no da soporte oficial a una app nativa con un backend separado, porque se apoya en cookies HTTP-only. La prueba debía demostrar que nuestra API puede hacer de cliente de Neon Auth de servidor a servidor, que Google funciona desde Expo Go y que cada petición cabe en los 10 ms de CPU del plan Free de Workers.

## Decisión

Se elige **A**. La API habla con la API REST de Neon Auth mediante `fetch`, sin SDK. La app solo conoce nuestras rutas `/v1/identidad/*`. Todo lo específico de Neon vive en el adaptador `NeonAuthProvider`, detrás del puerto `AuthProvider`.

Resultado de la prueba (Worker desechable `app-auth-spike` contra la rama `staging`): **todos los pasos pasaron**.

## Datos del proveedor

### URLs (no son secretas)

| Rama | Base de auth | JWKS |
|------|--------------|------|
| `staging` (`br-snowy-meadow-bglqp4rz`) | `https://ep-round-math-bgztw49p.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth` | `<base>/.well-known/jwks.json` |
| `ci-auth` (`br-old-fog-bgpl38rm`) | `https://ep-tiny-brook-bg9amils.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth` | `<base>/.well-known/jwks.json` |
| `production` | se habilita en la tarea 13 | |

Configuración en las dos ramas:

- correo y contraseña activados;
- verificación por código (OTP), opcional para entrar;
- revocar sesiones tras un reset: sí;
- Google con las claves compartidas de Neon;
- remitente compartido `auth@mail.myneon.app`.

### Cabecera `Origin`

Cada petición a Neon lleva `Origin`. Sin ella, Neon la rechaza.

- **`staging`:** se envía `https://app-api-staging.jerreramarcia.workers.dev`, que es dominio de confianza.
- **`ci-auth`:** no tiene dominios de confianza, pero `allow_localhost` está activo. Los tests envían `Origin: http://localhost`.
- **`production`:** `https://app-api-production.jerreramarcia.workers.dev`, que se añade en la tarea 13.

### Sesión y JWT

- **Cookie de sesión:** `__Secure-neon-auth.session_token`. Es opaca y dura 7 días. Es nuestro `refreshToken`: la API la recibe de Neon en `Set-Cookie`, se la da a la app en el cuerpo, y la reenvía a Neon como `Cookie`.
- **JWT:** `GET /token` con la cookie devuelve `{ token }`.
  - Firma EdDSA (Ed25519), verificable con `jose` (`createRemoteJWKSet` + `jwtVerify`).
  - Dura 900 s.
  - `iss` y `aud` son el host de neonauth de la rama.
  - Claims: `sub` (id del usuario en Neon, nuestro `authId`), `email`, `emailVerified`, `name`, `role`, `banned`, `banReason`, `banExpires`, `createdAt`, `updatedAt`, `id`, `iat`, `exp`.
- **Renovar:** es la misma llamada `GET /token` con la cookie. Si la sesión ya no vale → 401 `UNAUTHORIZED`.

### Cabecera `X-Refresh-Token`

El `refreshToken` (la cookie de sesión de Neon) identifica la sesión, y el token de acceso no. Por eso viaja en la cabecera `X-Refresh-Token` en dos rutas:

| Ruta | Bearer | `X-Refresh-Token` | Por qué |
| --- | --- | --- | --- |
| `POST /v1/identidad/salir` | no | **obligatoria** (400 `INVALID_REQUEST` si falta) | Tiene que poder revocar la sesión de Neon con el token de acceso ya caducado (dura 15 min). Con un token inválido responde igual 204, así que no filtra nada. Al no tener auth, se limita por IP (`salir:ip:<ip>`, 10 cada 10 min) con el mismo `RateLimiter` que el resto. |
| `POST /v1/identidad/cambiar-clave` | sí | **obligatoria** | Neon cambia la contraseña con la sesión del propio usuario y devuelve una sesión nueva. La API comprueba que el token pertenece al `authId` del Bearer. |

`X-Refresh-Token` es un secreto: `redact` lo oculta, y ni los logs ni Sentry lo reciben.

### Rutas por operación de `AuthProvider`

Todas son relativas a la base de auth, con cuerpo JSON.

| Operación | Llamada a Neon | Resultado observado |
|-----------|----------------|---------------------|
| `register` | `POST /sign-up/email {name,email,password}` | 200 y cookie de sesión. Envía el código de verificación por correo. Si el correo ya existe → 422 `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`, que el adaptador devuelve como `exists` (nunca un error). |
| `sendVerificationCode` | `POST /email-otp/send-verification-otp {email,type:"email-verification"}` | 200 |
| `verifyEmail` | `POST /email-otp/verify-email {email,otp}` | 200 y cookie de sesión nueva. Código malo → 400 `INVALID_OTP`. Demasiados intentos → `TOO_MANY_ATTEMPTS`: Neon invalida el código y el adaptador responde `EXPIRED_CODE` (hay que pedir otro). |
| `signIn` | `POST /sign-in/email {email,password}` | 200 y cookie. Credenciales malas → 401 `INVALID_EMAIL_OR_PASSWORD`. |
| `refresh` | `GET /token` con la cookie | ver «Sesión y JWT» |
| `signOut` | `POST /sign-out` con la cookie | invalida la sesión: el siguiente `/token` da 401 |
| `requestPasswordReset` | `POST /forget-password/email-otp {email}` | 200 `{success}`, exista el correo o no |
| `resetPassword` | `POST /email-otp/reset-password {email,otp,password}` | Código malo → 400 `INVALID_OTP`. Con el bueno, la contraseña vieja deja de valer. |
| `changePassword` | `POST /change-password {currentPassword,newPassword,revokeOtherSessions:true}` con la cookie | 200 y cookie **nueva**. La vieja y las demás sesiones dejan de valer. |
| `listLoginMethods` | `GET /list-accounts` con la sesión del propio usuario (ver «Cuentas enlazadas») | lista con `providerId` (`credential`, `google`) y `accountId` |
| `unlinkGoogle` | `POST /unlink-account {providerId:"google",accountId}` con la sesión del propio usuario (ver «Cuentas enlazadas») | sin `accountId` → 400 `VALIDATION_ERROR`. Quitar la única cuenta → 400 `FAILED_TO_UNLINK_LAST_ACCOUNT`, que se traduce a `LAST_LOGIN_METHOD`. |
| `startGoogle` | `POST /sign-in/social {provider:"google",callbackURL,disableRedirect:true}` | ver «Google» |
| `exchangeGoogle` | `GET /get-session?neon_auth_session_verifier=<v>` | ver «Google» |
| `verifyAccessToken` | local, con `jose` y el JWKS | sin llamada a Neon |
| `deleteIdentity` | `POST /admin/remove-user {userId}` con la sesión de una cuenta de servicio admin | 200 `{success}`. Después, entrar da 401 y renovar la sesión vieja da 401. Un usuario que ya no existe → 404 `USER_NOT_FOUND`, que el adaptador da por bueno. |

Los otros errores de Neon se traducen a `AuthError` en el adaptador. Un timeout o un 5xx pasa a `AUTH_PROVIDER_UNAVAILABLE`.

### Cuentas enlazadas

`/list-accounts` y `/unlink-account` solo funcionan con la sesión del propio usuario, y el puerto recibe el `authId` (la app no manda el refresh token en cada petición). El adaptador usa la cuenta de servicio:

1. Con su sesión de admin llama a `POST /admin/impersonate-user {userId}`. Neon responde con dos `Set-Cookie` de `session_token`: primero una vacía (borrado) y luego la buena. Vale la última con valor.
2. Con esa sesión suplantada llama a `/list-accounts` y, si hace falta, a `/unlink-account` con el `accountId` de Google.
3. Cierra siempre la sesión suplantada (`POST /sign-out`), también si algo falla.

### Límite de peticiones de Neon

Neon limita las entradas por IP: unas **5 llamadas a `/sign-in/email` cada 10 s**. A partir de ahí responde 429 con `x-retry-after` (segundos). El adaptador lo traduce a `RATE_LIMITED`.

- **Medido en la tarea 13 (2026-12-20, staging):** detrás del Worker, Neon **no** aplica ese límite. 22 entradas con correos distintos, 12 de ellas en paralelo en menos de 1 s, dieron todas 401 y ninguna 429. Las personas no comparten un límite común, pero Neon tampoco frena a una IP que prueba contraseñas con muchos correos.
- Por eso `entrar` tiene además un límite propio por IP (`entrar:ip:<ip>`, 5 por 60 s), aparte del de correo e IP.
- Para no gastar el límite, la sesión de la cuenta de servicio se guarda en la instancia del adaptador (una por isolate) y se reutiliza. Solo se vuelve a entrar cuando Neon responde 401 a esa sesión, y entonces se repite la llamada una vez.
- Los tests contra `ci-auth` reintentan los 429 tras `x-retry-after`.

### Google

El flujo probado en el iPhone con Expo Go:

1. **`iniciar`.** La API llama a `POST /sign-in/social` con `callbackURL` = nuestra ruta `vuelta`. `callbackURL` tiene que estar en un dominio de confianza; si no, la respuesta es 403 `INVALID_CALLBACKURL`.
   - Neon responde `{ url }`, que apunta a `<base>/sign-in/social/init?token=…`.
   - También fija las cookies `__Secure-neon-auth.session_challenge` y `__Secure-neon-auth.session_challange` (las dos grafías). Las llamamos «el challenge».
   - **La API devuelve a la app un JSON `{ url, challenge }`, no un 302.** El challenge son esas dos cookies unidas con `; `. La app lo guarda en memoria.
2. La app abre `url` con `WebBrowser.openAuthSessionAsync(url, returnTo)`.
3. Tras Google, Neon redirige a `vuelta` añadiendo `neon_auth_session_verifier`. `vuelta` devuelve la página de rebote hacia `returnTo` con el verificador.
4. **`canjear`.** La app envía `{ verifier, challenge }`. La API llama a `GET /get-session?neon_auth_session_verifier=<v>` con `Cookie: <challenge>`.
   - Neon responde 200 con la sesión y la cookie `session_token`.
   - Sin el challenge, la respuesta es 400.

Este cambio de forma (`iniciar` devuelve JSON y `canjear` recibe el challenge) sustituye al 302 que preveía el plan. El challenge ata el canje a quien inició el flujo, como PKCE.

**Riesgo conocido:** como en cualquier OAuth con esquema propio, quien inicia el flujo es quien puede canjearlo. Para reducirlo, `returnTo` admite solo:

- en producción, `traveltrovel://`;
- en staging, también `exp://`.

**`isNewUser`:** Neon no lo devuelve en el canje. El adaptador lo calcula así: el usuario es nuevo si su `createdAt` y el `createdAt` de la sesión distan menos de 60 s.

**Comprobado en la tarea 13 (2026-12-20, iPhone contra staging):** cuando entra con Google un correo que ya tiene cuenta con contraseña verificada, Neon enlaza Google a esa cuenta y la persona entra en el mismo perfil, con sus datos. Según el spec §7.7, si el correo no estaba verificado el adaptador devuelve `GOOGLE_EMAIL_CONFLICT`.

### Borrar un usuario desde el servidor

`POST /delete-user` no existe en Neon Auth (404). La vía que funciona es `POST /admin/remove-user`, con la sesión de un usuario que tenga el rol `admin`.

- Cada entorno tiene una **cuenta de servicio** con rol `admin`, cuyas credenciales son secretos del Worker: `AUTH_ADMIN_EMAIL` y `AUTH_ADMIN_PASSWORD`.
- El rol se asigna con `neon neon-auth user set-role <id> --branch <rama> --roles admin`.
- El adaptador entra con esa cuenta la primera vez que la necesita (borrar, o suplantar para las cuentas enlazadas) y guarda la sesión en la instancia; no sale tras cada operación (ver «Límite de peticiones de Neon»).

### Tests contra `ci-auth`

Neon guarda los códigos OTP cifrados: `neon_auth.verification.value` no es el código en claro. **Un test no puede leer el código.** Por eso:

- `markVerified` usa SQL sobre la rama `ci-auth` (`DATABASE_URL_CI_AUTH`):
  ```sql
  UPDATE neon_auth."user" SET "emailVerified" = true WHERE email = $1
  ```
  La ruta `POST /admin/update-user {userId,data:{emailVerified:true}}` también funciona.
- La cuenta de servicio de los tests se crea en `beforeAll` con un correo aleatorio y se promueve por SQL:
  ```sql
  UPDATE neon_auth."user" SET role = 'admin' WHERE id = $1
  ```
  Así el CI no necesita más secretos.
- Los casos del contrato que necesitan el código correcto (verificar con el código bueno, reset con código) **solo corren con el adaptador en memoria**. Con Neon se probaron a mano en esta prueba, y se repiten en el iPhone en la tarea 13.

## Medidas

**CPU por petición**, medida en Observability del panel de Cloudflare (`wrangler tail` no conecta desde la red local):

| Operación | CPU |
|-----------|-----|
| `signin` + JWT + verificación con JWKS | 0–7 ms |
| `signup` | 1–2 ms |
| `verify` | 5 ms |
| `refresh` | 0–1 ms |
| `change-password` | 2 ms |
| `forgot`, `reset`, `signout`, `accounts` | 0–1 ms |
| `admin/remove-user` | 0 ms |
| `google/start` | 1–7 ms |
| `google/back` | 1 ms |
| `google/exchange` | 3 ms |

El máximo es 7 ms, por debajo del límite de 10 ms. El tiempo total (wall time) va de 40 a 700 ms, casi todo esperando a Neon.

**Rate Limiting de Workers en el plan Free:** el binding `ratelimits` se despliega y funciona. Es aproximado: con un límite de 3 por 60 s dejó pasar unas 10 peticiones antes de cortar, porque cada ubicación cuenta por su lado.

- Se usa como `RateLimiter` contra abusos gruesos.
- Los periodos admitidos son 10 o 60 s, así que los límites del plan («por cada 10 minutos», «por hora») se aproximan con periodos de 60 s.
- Los reintentos de un código los limita además Neon por su cuenta.
- **Decisión de escala:** cada política se convierte a su equivalente en periodos de 60 s con `max(1, ceil(limit * 60 / windowSeconds))`. Casi todas (5 por 10 min, 3 por 10 min, 20 por hora y `salir` con 10 por 10 min) salen en 1 por 60 s y usan el binding `RATE_LIMIT_1` (límite 1, periodo 60). `entrar` por IP (5 por 60 s) usa `RATE_LIMIT_5` (límite 5, periodo 60). Las políticas se distinguen por la clave, que lleva el nombre de la ruta, y un test comprueba que cada política tiene su binding. El adaptador en memoria de los tests respeta la ventana exacta.
- **Consecuencia:** la resolución del binding es de 1 por 60 s y es aproximado, así que el límite efectivo es más laxo que el de la política (unos 10 por 10 min nominales para los intentos), y un reintento legítimo dentro de los 60 s puede recibir 429. Es una defensa contra abusos gruesos, no un límite exacto.

## Alternativas descartadas

- **B. Better Auth dentro de la API:** más control, pero más código propio que mantener (tablas, correo, OAuth) y más CPU por petición en el Worker, sobre todo al calcular el hash de las contraseñas. Queda como plan de salida: el puerto `AuthProvider` permite cambiar a B sin tocar los módulos.
- **La app hablando directamente con Neon Auth:** depende de cookies HTTP-only en una app nativa, que Neon no soporta, y ata la app al proveedor.

## Consecuencias

- Hay secretos nuevos por entorno:
  - `AUTH_ADMIN_EMAIL` y `AUTH_ADMIN_PASSWORD` (cuenta de servicio);
  - `AUTH_STATE_SECRET`;
  - en el CI, `NEON_AUTH_URL_CI`, `NEON_AUTH_JWKS_URL_CI` y `DATABASE_URL_CI_AUTH`.
- `NEON_AUTH_URL`, `NEON_AUTH_JWKS_URL` y `AUTH_ORIGIN` no son secretos y van en `vars`.
- El contrato de `google/iniciar` y `google/canjear` cambia respecto al plan original (JSON con el challenge).
- Hasta la beta, los correos salen del remitente compartido de Neon. En la beta hará falta un proveedor de correo propio con dominio, y claves propias de Google.
- El esquema `neon_auth` vive en la misma base de datos. Nuestro código solo lo toca en los tests (SQL sobre `ci-auth`) y en las comprobaciones manuales.
