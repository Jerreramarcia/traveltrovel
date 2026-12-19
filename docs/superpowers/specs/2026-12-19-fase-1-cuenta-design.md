# Fase 1 · Cuenta: diseño corto

Fecha: 2026-12-19. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7.4, §7.8, §7.11, §8.3, §9 y §10). Ese documento sigue siendo la fuente de verdad. Este fija solo las decisiones abiertas de la fase 1.

## 1. Intención

Una persona real crea su cuenta desde el iPhone y la gestiona entera:
- entra o sale;
- verifica su correo y recupera la contraseña;
- edita su perfil y sus ajustes;
- descarga sus datos y borra su cuenta.

Todo a coste cero y sin dominio propio, que llega en el hito de beta.

La identidad queda desacoplada del proveedor:
- **la app no sabe qué proveedor de auth hay detrás**;
- la API lo usa solo a través del puerto `AuthProvider`.

Cambiar de proveedor toca un adaptador de la API y nada más.

## 2. Objetivos

- Registro con nombre, correo y contraseña, más dos casillas: tener 18 años o más y aceptar los términos. Queda registrada la versión de los términos que se aceptó.
- Verificación del correo con un **código de 6 dígitos**, que se escribe en la app.
- Entrar con correo y contraseña, o con Google.
- Recuperar la contraseña con un código de 6 dígitos y poner la nueva.
- Cambiar la contraseña desde los ajustes (boceto 109). Al cambiarla, se cierran las sesiones de los demás dispositivos.
- Cuentas conectadas: conectar y desconectar Google (boceto 110). Nunca se puede quedar una cuenta sin ninguna forma de entrar.
- Cerrar sesión.
- Perfil:
  - lo propio: nombre, usuario único, ciudad y «sobre ti»;
  - perfil público de solo lectura (boceto 26). Los contadores de planes, viajeros y viajes salen a 0 hasta las fases que los llenan.
- Primeros pasos (boceto 25): ciudad, gustos, presupuesto e intención. Se puede omitir.
- Ajustes: idioma (los 6 del boceto 111; la interfaz solo está traducida al español), moneda (EUR, USD, GBP y JPY), preferencias de notificaciones (solo se guardan; los avisos llegan en fases posteriores) y los interruptores de privacidad del boceto 28 (solo se guardan).
- Descargar mis datos (bocetos 93 y 83): un JSON con todo lo que guardamos de la persona en esta fase, que se comparte con la hoja de compartir del sistema.
- Eliminar la cuenta (bocetos 92 y 84): la persona confirma escribiendo ELIMINAR. Se borra la identidad en el proveedor, el perfil queda anonimizado y se emite el evento de dominio `CuentaEliminada` para que las fases futuras borren lo suyo.
- Términos y privacidad (bocetos 91 y 123–126): textos provisionales, versionados en el repo.

## 3. No-objetivos de la fase 1

- **Entrar con Apple.** Exige la cuenta de Apple Developer (de pago), que llega en el hito de beta. El botón se ve desactivado, con el texto «Muy pronto».
- **Enlaces en los correos.** Hasta la beta, solo códigos (decisión del usuario).
- **Correo propio de la app** (puerto `EmailSender`). Los únicos correos de la fase son los de auth, y los envía el proveedor. La descarga de datos no se manda por correo: se entrega en la app.
- **Foto de perfil.** Necesita `FileStorage` (fase 5). Hasta entonces se muestra la inicial.
- Cambiar el correo de la cuenta. Se hará cuando haya enlaces y dominio.
- MFA.
- Panel del creador, planes comprados y cobros del perfil (fases 8–9).

## 4. Anti-objetivos

- Que la app importe el SDK del proveedor de auth, o que cualquier código fuera del adaptador conozca a Neon.
- Que un fallo del proveedor deje a alguien dentro sin sesión válida. La API rechaza todo token que no verifique.
- Que el correo de la persona llegue a los logs o a Sentry, o que lo hagan los tokens.
- Que la cuenta de una persona se una a datos ajenos por coincidir el correo sin haberlo verificado.

## 5. Restricciones

- Coste cero. Workers Free con 10 ms de procesador por petición. Neon Free.
- Sin dominio. Sin cuenta de Apple Developer.
- iPhone con Expo Go. Android solo con APK, sin dispositivo físico.

## 6. Enfoques

**A. Neon Auth (Better Auth gestionado por Neon), elegido por el usuario.**
- Ventajas:
  - Los usuarios viven en nuestra Postgres, en el esquema `neon_auth`.
  - Es gratis hasta 60.000 usuarios activos al mes.
  - Envía los códigos con un remitente compartido, válido para desarrollo y pruebas, así que no hace falta dominio.
  - Las contraseñas se cifran fuera de nuestro Worker, lo que evita el límite de procesador.
  - Para Google hay claves compartidas de desarrollo.
- Riesgo: Neon no da soporte oficial a apps nativas con una API separada, porque gestiona la sesión con cookies HTTP-only. Hay apps nativas que lo usan llamando a su REST desde código nativo, sin navegador, así que es viable, pero se valida con la prueba de concepto de §7.1.

**B. Better Auth dentro de nuestra API.**
- Ventajas: soporte oficial para Expo y control total.
- Contras:
  - Cifrar contraseñas puede pasar de 10 ms de procesador.
  - Sin dominio no hay proveedor de correo fiable para los códigos.
- Es el plan B si la prueba de concepto de A falla.

**Descartado:** escribir la autenticación a mano. Es demasiado riesgo de seguridad para dos personas.

## 7. Cómo se construye

### 7.1 Primero, una prueba de concepto (gate de la fase)

Antes de nada se prueba, de punta a punta, contra la rama `staging` de Neon:
- habilitar Neon Auth;
- desde el Worker, sin navegador: registrarse, verificar con el código, entrar, obtener el JWT y validarlo con el JWKS, renovarlo, cerrar sesión y borrar el usuario;
- Google desde Expo Go, con la página de rebote en el Worker (ver 7.3).

Criterio de paso: todo lo anterior funciona y ninguna petición del Worker pasa de 10 ms de procesador. Si no pasa, se vuelve al usuario con el plan B antes de seguir.

### 7.2 Quién habla con quién

```
App ──HTTP──▶ API /v1/identidad/* ──AuthProvider──▶ Neon Auth (REST)
App ──Bearer JWT──▶ API /v1/... (cualquier ruta privada)
```

- La app solo habla con nuestra API. Las rutas de `identidad`, como `registro`, `verificar`, `entrar`, `google/iniciar`, `google/canjear`, `renovar`, `salir`, `recuperar`, `nueva-clave`, `cambiar-clave` y `cuentas-conectadas`, delegan en `AuthProvider`.
- El adaptador de Neon es el único que conoce:
  - sus URLs;
  - el `Origin` de confianza;
  - las cookies de sesión;
  - el endpoint del JWT.
- La sesión que recibe la app tiene dos partes:
  - un token de acceso de vida corta, el JWT de Neon (15 min);
  - un token de renovación opaco, el token de sesión de Neon (7 días).
  
  La app los guarda en `expo-secure-store` y los manda como `Authorization: Bearer`. El token de renovación solo se envía a `/v1/identidad/renovar`.
- Un middleware de la API verifica el JWT con el JWKS (cacheado) y deja en el contexto un `UsuarioAutenticado` con nuestro id. Ese id sale de `perfil` y se resuelve a partir del id del proveedor.

### 7.3 Google sin dominio

1. La app abre en el navegador del sistema (`expo-web-browser`) `GET /v1/identidad/google/iniciar`.
2. La API redirige a Neon Auth, y después a Google.
3. A la vuelta, Neon redirige a una **página de rebote en nuestro Worker**. El dominio `*.workers.dev` es el que se da de alta como dominio de confianza en Neon.
4. La página de rebote reenvía el verificador a la app por su esquema (`traveltrovel://` en el build o `exp://` en Expo Go).
5. La app lo canjea en `POST /v1/identidad/google/canjear` por la sesión.

Hasta la beta se usan las claves compartidas de Neon, así que Google muestra «Neon» en la pantalla de consentimiento. En la beta pasan a ser nuestras.

### 7.4 Módulos y datos

Se siguen las reglas del spec §7.5 y §7.6.

- **`identidad`**
  - Casos de uso de registro, entrada y sesión, sobre el puerto `AuthProvider`.
  - `AuthProvider`: `registrar`, `verificarCorreo`, `reenviarCodigo`, `entrar`, `iniciarGoogle`, `canjearGoogle`, `renovar`, `salir`, `pedirRecuperacion`, `restablecerClave`, `cambiarClave`, `listarCuentas`, `desconectarCuenta`, `verificarToken`, `borrarIdentidad`. Firmas exactas en el plan.
  - Adaptadores: `neon` (real) y `en-memoria` (tests). Los dos pasan la misma batería de tests de contrato.
- **`perfil`**
  - Tabla `perfil.perfiles`:
    - `id` UUID v7 nuestro;
    - `auth_id` único;
    - `nombre`;
    - `usuario` único, sin distinguir mayúsculas;
    - `ciudad`;
    - `sobre_ti`;
    - `idioma`;
    - `moneda` ISO 4217;
    - `preferencias` JSON validado con zod (gustos, presupuesto, intención, notificaciones y privacidad);
    - `eliminado_en`;
    - fechas.
  - El perfil se crea al terminar el registro o en la primera entrada con Google.
  - Orquesta la descarga de datos y el borrado, con eventos.
- **`soporte-legal`**
  - Tabla `soporte_legal.aceptaciones`: `perfil_id`, `documento`, `version` y `aceptado_en`.
  - Los textos viven en `packages/contracts` o en la app, versionados (por ejemplo `terminos-uso@2026-12-19`).
- **`notificaciones`**: sin código en esta fase. Los correos de auth los envía el proveedor.
- El esquema `neon_auth` es del proveedor:
  - nuestro código no lo lee ni lo escribe;
  - Drizzle no lo gestiona (se excluye de las migraciones).

### 7.5 Seguridad

- Límite de peticiones en las rutas de `identidad`, por IP y por correo, detrás de un puerto `RateLimiter`. El adaptador se elige en el plan (binding de Cloudflare o tabla en Postgres) tras comprobar que es gratis.
- Respuestas que no revelan si un correo existe (al recuperar la contraseña y al registrarse).
- Un helper de redacción común quita de los logs los correos y los tokens. Así se cierra también el pendiente de `DrizzleQueryError` de la fase 0.
- Sin verificar el correo se puede entrar y explorar. Lo que exija tener el correo verificado se comprueba en la API con `emailVerificado`, que viene del JWT.

### 7.6 La app

- Pantallas: los bocetos de §9 de la fase 1. Son orientativos: cuentan los flujos, no los textos de relleno.
- Las rutas privadas usan un guard de sesión. Sin sesión se puede explorar las pestañas, y la pestaña Perfil muestra Entrar o crear cuenta.
- Formularios con react-hook-form y los esquemas zod del contrato.
- El cliente tipado añade el Bearer y, ante un 401, renueva una sola vez antes de reintentar.

### 7.7 Decisiones menores (tomadas por Claude, corregibles)

- **Nombre de usuario:** al registrarse se genera a partir del nombre, con un sufijo si ya existe, y luego se puede editar. Solo admite minúsculas, números, `.` y `_`, de 3 a 30 caracteres.
- **Google con un correo ya registrado:** se une a la cuenta existente solo si Google da el correo como verificado (Google siempre lo hace) y la cuenta existente lo tenía verificado. Si no, se responde un error que pide entrar con contraseña y conectar Google desde los ajustes.
- **Casilla de 18 años:** se guarda como una aceptación más (`documento = 'mayoria-edad'`).
- **Orden al borrar la cuenta:**
  1. Se borra la identidad en el proveedor. Si falla, se devuelve error y no se toca nada.
  2. En una transacción se anonimiza el perfil (nombre «Usuario eliminado», usuario `eliminado-<id>`, campos libres a null y `eliminado_en`).
  3. Se emite `CuentaEliminada`.
- **Entornos:** Neon Auth se habilita en las ramas `staging` y `production`, y en una rama `ci-auth` para los tests de contrato. Cada rama tiene sus propios usuarios.

## 8. Pendientes de la fase 0 que entran aquí

- `defaultHook` → `INVALID_REQUEST`, y mapear `HTTPException`.
- Decidir si `application` puede importar `@app/contracts`. Propuesta: no; los casos de uso usan tipos propios y la capa HTTP traduce.
- Quitar de los logs los params de `DrizzleQueryError` (ver 7.5).

## 9. Criterios de aceptación

- Los flujos de §2 funcionan en el iPhone con Expo Go contra staging, y hay un vídeo de cada uno.
- Tests de contrato de `AuthProvider` en verde con los dos adaptadores:
  - el de Neon corre contra una rama de Neon dedicada a tests (`ci-auth`), con usuarios creados y borrados por el propio test;
  - un código que no se puede leer del correo se sustituye por la vía admin del proveedor.
- Tests de integración de `perfil` y `soporte-legal` con Postgres real.
- Flujo de Maestro de registro y entrada, escrito y aplazado igual que en la fase 0.
- Borrar una cuenta deja el perfil anonimizado y la identidad borrada en el proveedor. Se comprueba con SQL en staging.
- El JSON de la descarga contiene el perfil, las preferencias y las aceptaciones, y no contiene tokens.
- Desplegado en staging y producción. Checklist aprobada por el usuario.

## 10. Lo que queda al constructor (el plan)

- Las firmas exactas de los puertos y los nombres de las rutas.
- El adaptador de `RateLimiter`.
- Cómo se ejecuta el test de contrato de Neon en el CI (secretos y rama).
- La organización de las pantallas en Expo Router.
- El texto provisional de los documentos legales.
