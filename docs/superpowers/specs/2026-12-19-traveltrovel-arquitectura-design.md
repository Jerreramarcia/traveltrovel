# TravelTrovel · Arquitectura y fases hasta producción

- Fecha: 2026-12-19
- Estado: aprobado por el usuario (2026-12-19)
- Autores: Jota (producto) y Claude (desarrollo)

Las decisiones marcadas como **[decidido]** las tomó el usuario. Las marcadas como **[propuesta]** son de Claude, el usuario no ha puesto objeción y pueden cambiarse. Lo marcado como **[se decide en la fase N]** queda abierto a propósito.

## 1. Intención y porqué

TravelTrovel es una app móvil de planes de viaje:
- Los viajeros planifican por presupuesto y fechas.
- Gestionan sus viajes con su grupo: itinerario, cartera de reservas, fotos, gastos compartidos con saldos y un modo «Hoy» durante el viaje.
- Hay un marketplace donde los creadores publican los planes de los viajes que han hecho, con el sello «Plan probado», gratis o de pago.

Es un producto real que van a llevar a producción dos personas: el usuario y Claude. Por eso el usuario pide bases sólidas antes de escribir código:
- código organizado y fácil de mantener, no espagueti;
- poder cambiar de base de datos, de auth o de cualquier proveedor sin reescribir la app;
- avanzar por fases verificables: una fase no se cierra hasta que funciona perfectamente.

Este documento fija la arquitectura, la organización del código, las reglas de trabajo y las fases hasta el lanzamiento. Cada fase tendrá después su propio diseño corto y su propio plan.

## 2. Objetivos

1. Una sola base de código para iPhone, Android y una web mínima.
2. Desacople real de los proveedores: base de datos, auth, almacenamiento de ficheros, tiempo real, pagos, correo, push, mapas y búsqueda van detrás de interfaces propias. Cambiar uno supone escribir un adaptador nuevo y pasar los mismos tests, sin tocar el dominio ni la app.
3. Las apps ya instaladas no se rompen cuando cambia la infraestructura.
4. Fronteras entre módulos comprobadas automáticamente en CI, no solo por disciplina.
5. Cada fase entrega algo usable y probado en dispositivos reales.

## 3. No-objetivos

- Microservicios o una función serverless por módulo. Es un monolito modular. Se podrá partir más adelante si hace falta.
- Una web completa. La web solo cubre lo que exigen los enlaces: aceptar invitaciones, ver el resumen de saldos sin cuenta y ver planes compartidos.
- Infraestructura multirregión o autoescalado complejo antes del lanzamiento.
- Reproducir los datos de los bocetos. Importes, fechas, nombres y recuentos son de relleno.

## 4. Anti-objetivos (fracaso aunque funcione)

- Un módulo lee o escribe las tablas de otro.
- Lógica de negocio en las pantallas, en las rutas HTTP o escondida en la base de datos (triggers, RLS, funciones SQL con reglas de negocio).
- Tipos de un proveedor (Drizzle, Stripe, la librería de auth…) fuera de su adaptador.
- Un cambio de proveedor obliga a publicar una versión nueva de la app.
- Una versión antigua de la app instalada deja de funcionar sin aviso.
- Dinero con decimales de coma flotante.
- Código sin tests en dominio y casos de uso.

## 5. Restricciones

- El usuario desarrolla en Windows. iOS se compila con EAS Build, sin Mac.
- Equipo de dos personas: todo lo que haya que operar debe ser gestionado.
- **[decidido] Coste cero hasta la beta.** Solo se usan planes gratuitos. Lo que cuesta dinero se aplaza al hito de beta: Apple Developer (99 USD/año), Google Play Console (25 USD, pago único) y el dominio (unos 10 €/año). Consecuencias:
  - En iPhone se prueba con Expo Go hasta la beta. Se evitan módulos nativos que no estén en Expo Go; si una fase necesita uno, se avisa antes.
  - En Android se prueba con development builds instalados como APK, que no necesitan cuenta de Google Play.
  - Sin dominio, la API usa el subdominio gratuito de su hosting. Los correos de verificación solo llegan a direcciones de prueba hasta tener dominio.
- **[decidido] El nombre de la app cambiará.** «TravelTrovel» es un nombre de trabajo provisional. El nombre definitivo, el identificador de la app (bundle id / package name) y el dominio se fijan antes de la beta, porque el identificador no se puede cambiar tras publicar. Hasta entonces, el código no repite el nombre: los paquetes internos usan un ámbito neutro (por ejemplo `@app/contracts`) y el nombre visible sale de una sola constante de configuración.
- Usuarios en la UE: RGPD. Borrar la cuenta y descargar los datos son obligatorios, y ya están en los bocetos.
- Reglas de Apple: si hay login con Google debe haber «Iniciar sesión con Apple», y la cuenta debe poder borrarse desde la app.
- Diseños: 145 bocetos en `disenos/*.dc.html`, con índice en `disenos/canvas.json`. La fuente de verdad es el artifact «Bocetos app de planes de viaje» (slug `2bcc7d5b-0f71-450f-b031-8dadfb38438b`). Son orientativos en dos sentidos: sus datos son de relleno, y no se meten funcionalidades de otras fases que aparezcan en ellos. **[decidido 2026-12-21]** El aspecto visual sí se sigue: las fases 0–2 se hicieron solo funcionales y la fase 2b las ajusta a los bocetos.
- Estilo visual de los bocetos:
  - colores: fondo `#F3F5F4`, texto `#10231F`, acento `#0B6E5F`, acento claro `#DCEFEA`, bordes `#DDE4E1`, texto secundario `#52625E`;
  - tipografías: Inter para el texto y Space Grotesk para los títulos;
  - botones de 44–48 px y radios de 14–18 px.
- Repositorio: `https://github.com/Jerreramarcia/traveltrovel`, **[decidido] público** desde el 2026-12-19, para tener reglas de rama gratis (el CI en verde bloquea el merge a `main`). Solo se usa la cuenta Jerreramarcia. Los secretos y las notas personales nunca se commitean. Autor de los commits: `Jota <jerreramarcia@gmail.com>`, configurado con `git config` local. **[propuesta]** Sin firma criptográfica GPG ni SSH: no la ha pedido el usuario.

## 6. Enfoques considerados

| Enfoque | Qué es | Por qué sí o por qué no |
|---|---|---|
| A. App → Supabase directo | La app usa el SDK de Supabase. La seguridad vive en RLS y el tiempo real y los ficheros van por Supabase. | Descartado. El desacople sería solo de fachada: cambiar de proveedor obliga a reescribir la seguridad y la app, y rompe las versiones instaladas. |
| **B. App → API propia → infraestructura intercambiable** | La app solo conoce un contrato HTTP tipado. La API es hexagonal: dominio, casos de uso, puertos y adaptadores. | **[decidido]** Es la única opción que da desacople real. Coste: un servicio más que desplegar y vigilar, y el tiempo real lo montamos nosotros. |
| C. Microservicios o serverless por módulo | Un servicio por módulo. | Descartado. Para dos personas multiplica despliegues y fallos sin ganar desacople. |

Descartados antes, en el brainstorming inicial:
- Flutter + Firebase: un segundo lenguaje y una base de datos no relacional que complica los saldos.
- NestJS: demasiado armazón para dos personas. Hono basta con la estructura hexagonal hecha a mano.

## 7. Arquitectura

### 7.1 Visión general

```
 App Expo (iOS, Android, web mínima)
        │  HTTPS + contrato tipado (packages/contracts)
        ▼
 API (Hono, TypeScript)
   http → casos de uso → dominio
              │ puertos (interfaces)
              ▼
   adaptadores: Postgres · auth · ficheros · tiempo real · pagos · correo · push · mapas · búsqueda
```

La app nunca habla directamente con la base de datos ni con un proveedor de datos. Las únicas excepciones son las que exige el sistema operativo o el proveedor en el propio dispositivo:
- los SDK nativos de login de Apple y Google, que devuelven un token que la app entrega a la API;
- la hoja de pago nativa de Stripe;
- el registro del token de push.

Aun así, la decisión de quién eres y qué puedes hacer siempre la toma la API.

### 7.2 Stack

| Pieza | Elección | Marca |
|---|---|---|
| App | Expo (React Native) + TypeScript, Expo Router | [decidido] |
| Estado de servidor en la app | TanStack Query | [propuesta] |
| Formularios | react-hook-form + esquemas zod compartidos | [propuesta] |
| API | Hono, escrita sin depender de un runtime concreto: corre en Cloudflare Workers (gratis) y puede pasar a Node en un contenedor sin reescribirse | [propuesta] |
| Contrato | Esquemas zod en `packages/contracts`, OpenAPI generado con `@hono/zod-openapi` y cliente tipado para la app | [propuesta] |
| Base de datos | PostgreSQL gestionado, solo como Postgres y detrás de un adaptador. Candidata gratuita: Neon, cuyo driver HTTP funciona desde Workers | [propuesta]. Se confirma en la fase 0 tras verificar los límites gratuitos vigentes |
| Acceso a datos | Drizzle ORM y drizzle-kit para las migraciones, solo dentro de los adaptadores | [propuesta] |
| Monorepo | pnpm workspaces + Turborepo | [propuesta] |
| Tests | Vitest (dominio, casos de uso, API), Postgres real en CI para integración, Maestro para e2e móvil | [propuesta] |
| Calidad | ESLint + typescript-eslint, Prettier, dependency-cruiser para las fronteras | [propuesta] |
| Observabilidad | Sentry en app y API, logs estructurados con pino | [propuesta] |
| CI | GitHub Actions; EAS Build, Submit y Update para móvil | [propuesta] |
| Hosting de la API | Candidata gratuita: Cloudflare Workers; ficheros en Cloudflare R2 detrás de `FileStorage` | [propuesta]. Se confirma en la fase 0 tras verificar los límites gratuitos vigentes. Ficheros [decidido en la fase 5]: R2 con binding, por la API y nunca con enlaces públicos |
| Auth | Detrás del puerto `AuthProvider`. Candidata: Better Auth dentro de la API, con los usuarios en nuestra Postgres | [se decide en la fase 1] |
| Tiempo real | Detrás del puerto `RealtimeBus`: SSE o WebSocket propios, o un servicio gestionado | [se decide en la fase 3] |
| Sin conexión | Caché persistida de TanStack Query en `expo-sqlite` (kv-store), por cuenta, más una cola propia de cambios pendientes solo para gastos y pagos | [decidido en la fase 5]. Detalle en `docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md` §2.5 |
| Búsqueda | Detrás de `SearchIndex`. Arranca con búsqueda de texto de Postgres | [se decide en la fase 6] |
| Pagos | Stripe y Stripe Connect detrás de `PaymentGateway` y `PayoutProvider` | [decidido] Stripe Connect; detalle en las fases 8–9 |

### 7.3 Estructura del monorepo [propuesta]

```
traveltrovel/
├─ apps/
│  ├─ mobile/            Expo: iOS, Android y web mínima
│  └─ api/               Hono: monolito modular
├─ packages/
│  ├─ contracts/         esquemas zod de peticiones y respuestas, y cliente tipado
│  ├─ shared/            núcleo compartido: Money, ids, fechas, errores, Result
│  ├─ ui/                tokens de diseño y componentes base
│  └─ config/            tsconfig, eslint y prettier compartidos
├─ docs/
│  ├─ superpowers/specs/ diseños
│  ├─ superpowers/plans/ planes
│  └─ adr/               una nota por decisión de arquitectura
├─ disenos/              bocetos (referencia, no se importan)
└─ .github/workflows/    CI
```

### 7.4 Módulos de código [decidido]

Módulos de dominio:

| Módulo | Qué cubre | Puertos externos |
|---|---|---|
| `identidad` | registro, login con correo, Apple y Google, verificar correo, recuperar contraseña, cuentas conectadas, sesiones | `AuthProvider` |
| `perfil` | perfil, perfil público, idioma, moneda, preferencias de notificaciones, borrar cuenta, descargar datos | — |
| `viajes` | viajes, itinerario con días y paradas, archivar y eliminar, Timeline, Hoy | — |
| `grupo` | miembros, roles, invitaciones por enlace y a gente sin cuenta, salir del viaje | — |
| `gastos` | gastos, reparto, saldos, liquidaciones, divisas, escanear ticket | `ExchangeRates`, `ReceiptOcr` |
| `cartera` | reservas, QR, importar desde correo o PDF | `BookingParser` |
| `lugares` | buscar un sitio por mapa, dirección o enlace | `Geocoding` |
| `medios` | fotos y vídeos de viajes, paradas y planes | `FileStorage` |
| `planes` | asistente de publicación, estados y revisión, Plan probado, ficha, búsqueda, usar un plan en un viaje | `SearchIndex` |
| `comunidad` | reseñas, valoraciones, denuncias, moderación, creadores ocultos («Dejar de ver planes de X») y avisos de cambio de una parada | — |
| `guardados` | planes y lugares guardados, listas | — |
| `compras` | checkout, pago, recibos, reembolso con garantía de 7 días, planes comprados | `PaymentGateway` |
| `creadores` | alta, datos fiscales, cuenta de cobros, retiradas, panel de ingresos | `PayoutProvider` |
| `planificar` | destinos posibles, dónde y cuándo, vuelos y alojamiento con afiliados | `TravelOffers` |

Módulos transversales:
- `notificaciones`: dentro de la app, push y correo, con los puertos `PushSender` y `EmailSender`.
- `soporte-legal`: ayuda, contacto con soporte, textos legales y registro de la versión de los términos que aceptó cada usuario.

Núcleo compartido (`packages/shared`): `Money`, ids, fechas con zona horaria, errores de dominio, `Result`, eventos de dominio.

`identidad` va separada de `perfil`: el proveedor de auth solo responde «quién eres», y los datos del usuario viven en `perfil` con un id nuestro. Cambiar de auth no toca los datos de nadie.

### 7.5 Estructura interna de un módulo de la API [propuesta]

```
apps/api/src/modules/<modulo>/
├─ domain/          entidades, objetos de valor, reglas, eventos. Solo importa packages/shared
├─ application/     casos de uso y puertos (interfaces) que necesita
├─ infrastructure/  adaptadores: repositorios Drizzle, clientes de proveedores
├─ http/            rutas Hono: traducen contrato ⇄ caso de uso, sin reglas de negocio
└─ index.ts         API pública del módulo: casos de uso y eventos que expone
```

La API se ensambla en `apps/api/src/main.ts`, la raíz de composición. Es el único sitio que elige qué adaptador implementa cada puerto, según la configuración del entorno.

### 7.6 Reglas de dependencia (se comprueban en CI con dependency-cruiser)

1. `domain` no importa nada salvo `packages/shared`: ni Hono, ni Drizzle, ni otro módulo.
2. `application` importa `domain` y `packages/shared`. No importa `infrastructure` ni `http`.
3. `infrastructure` implementa los puertos de `application`. Es el único sitio donde aparecen Drizzle y los SDK de proveedores.
4. `http` solo llama a casos de uso y usa `packages/contracts`.
5. Un módulo solo importa de otro a través de su `index.ts`. Nunca de sus carpetas internas.
6. Cada módulo es dueño de su esquema de Postgres (`viajes.*`, `gastos.*`…). Ningún módulo consulta el esquema de otro. **[propuesta]** Las claves foráneas entre esquemas solo se permiten hacia `perfil.usuarios`. El resto de referencias entre módulos van por id y se mantienen coherentes con eventos.
7. En la app, las rutas de `app/` solo componen pantallas de `src/features/<modulo>/`. Las features no se importan entre sí salvo por su `index.ts`. Nadie llama a `fetch` fuera del cliente tipado.

Comunicación entre módulos:
- **Lectura síncrona:** a través del `index.ts` del otro módulo. Ejemplo: `gastos` pregunta a `grupo` si alguien es miembro del viaje.
- **Efectos:** eventos de dominio. Ejemplo: `CuentaEliminada` hace que cada módulo borre o anonimice lo suyo.
- **[propuesta]** Al principio los eventos se publican en proceso y se guardan en una tabla de salida (outbox) en la misma transacción. Así no se pierden y se pueden pasar a una cola externa sin cambiar los módulos.

### 7.7 Estructura de la app [propuesta]

```
apps/mobile/
├─ app/                 rutas de Expo Router (finas: solo componen)
├─ src/features/<modulo>/  pantallas, componentes, hooks y llamadas a la API de ese módulo
├─ src/lib/             cliente de la API, sesión, i18n, Sentry
└─ (packages/ui)        tokens y componentes base compartidos
```

- Textos en i18n desde el primer día: español primero. El boceto 111 tiene selector de idioma.
- La app no repite reglas de negocio. Valida formularios con los mismos esquemas zod del contrato. Los cálculos que haga falta hacer sin conexión, como los saldos provisionales, están en `@app/shared` (`packages/shared/src/expenses/`) desde la fase 5, y los usan la API y la app.

### 7.8 Datos

- Ids UUID v7, generados por quien crea el registro (app o API). Facilitan el modo sin conexión y no dependen de la base de datos.
- Dinero: entero en unidades menores (céntimos) más el código de divisa ISO 4217. Nunca `float`.
- Fechas: instantes en UTC. Cada viaje guarda su zona horaria, porque «Hoy» y el Timeline dependen de la hora local del destino.
- Migraciones versionadas en el repo, solo hacia delante, aplicadas por el CI en cada entorno.
- RGPD: cada módulo sabe exportar y borrar o anonimizar los datos de un usuario. `perfil` orquesta la exportación y el borrado con eventos.

### 7.9 Personas sin cuenta (según los bocetos 85, 97, 100, 103 y 145)

- **Participante sin cuenta en un viaje** (boceto 145): se añade con nombre, y correo o teléfono opcionales.
  - Se le pueden apuntar gastos. Ve su resumen de saldos por un enlace, sin registrarse ni instalar nada: ese enlace llega con el dominio, en el hito de la beta cerrada (en la fase 4 el organizador le manda el resumen en texto con «Exportar»).
  - Si un día se registra, se une a su cuenta y conserva todo (boceto 85).
  - Modelo: `grupo` tiene **participantes**. Un participante tiene un `usuarioId` opcional. `gastos` referencia siempre al `participanteId`, nunca al usuario. Al registrarse, el participante gana su `usuarioId` y no se migra nada.
  - El enlace de resumen (hito de la beta, con el dominio) es un token opaco, revocable, de solo lectura y limitado a ese participante en ese viaje.
  - RGPD: los datos del participante pertenecen al viaje. Se borran o anonimizan si lo pide él o el organizador, o al eliminar el viaje.
- **Visitante sin cuenta en el marketplace** (bocetos 100 y 103): puede leer los planes gratis. Guardar, usar un plan en un viaje o comprar exige cuenta (bocetos 97 y 103). No hay compra como invitado.

### 7.10 Compatibilidad con apps instaladas [propuesta]

- Contrato versionado (`/v1`). Dentro de una versión solo se hacen cambios compatibles: añadir campos opcionales o endpoints nuevos.
- Un cambio incompatible abre `/v2`, y `/v1` se mantiene mientras haya versiones de la app que lo usen.
- Un endpoint de versión mínima permite que la API pida actualizar la app cuando sea imprescindible.
- Los arreglos de la parte JavaScript se publican con EAS Update, ligados a la versión nativa (runtime version).

### 7.11 Seguridad

- Toda decisión de acceso se toma en los casos de uso de la API. Ejemplo: «¿es miembro de este viaje?».
- Secretos solo en las variables de cada entorno, nunca en el repo. Se validan con zod al arrancar: si falta uno, la API no arranca.
- Los ficheros se suben con URL firmadas que emite la API y caducan pronto.
- Límite de peticiones en los endpoints de auth y de invitaciones.

## 8. Forma de trabajar

### 8.1 Ciclo de cada fase

1. **Diseño corto de la fase** (skill brainstorming): decisiones abiertas de la fase y criterios de aceptación concretos. Va en `docs/superpowers/specs/`.
2. **Plan** (skill writing-plans): solo de esa fase. Va en `docs/superpowers/plans/`.
3. **Implementación con tests primero**, en ramas cortas desde `main`.
4. **Revisión**: Claude revisa con code-review; el usuario revisa y hace el merge. Claude no hace merge.
5. **Verificación**: criterio de «hecho» (8.3).
6. **Aprobación del usuario** con la checklist de aceptación de la fase.

### 8.2 Git y calidad [propuesta]

- Trunk-based: `main` siempre desplegable; ramas `feat/…`, `fix/…` y `chore/…` que viven pocos días.
- Pull request a `main` con el CI en verde. Squash merge.
- Conventional Commits.
- Cada decisión de arquitectura o de proveedor deja un ADR corto en `docs/adr/`.
- TypeScript estricto: `strict`, `noUncheckedIndexedAccess`, y sin `any` sin justificar.
- El CI ejecuta, en este orden: lint, typecheck, comprobación de fronteras, tests, build. Cualquier fallo bloquea el merge.

### 8.3 Cuándo una fase está hecha

- Tests de dominio, de casos de uso, de integración (API + Postgres real) y end-to-end en verde.
- Tests de contrato de cada puerto, pasados por todos sus adaptadores: el de memoria y el real. Es lo que demuestra que un proveedor se puede cambiar.
- CI en verde y código revisado.
- Probado en un iPhone y un Android físicos. Hasta la beta: iPhone con Expo Go y Android con development build.
- Desplegado en staging.
- Vídeo o demo comparado con los bocetos de la fase.
- Checklist de aceptación aprobada por el usuario.

### 8.4 Entornos

| Entorno | Qué es | Cuándo se despliega |
|---|---|---|
| local | API y Postgres en local (Docker), app en Expo Go o development build | — |
| staging | API, base de datos y ficheros propios, y builds internos de la app | en cada merge a `main` |
| prod | API, base de datos y ficheros propios, y builds de las tiendas | con una etiqueta de versión, tras aprobación |

## 9. Fases hasta producción

| # | Fase | Módulos y piezas | Bocetos principales | Termina cuando |
|---|---|---|---|---|
| 0 | Cimientos | cuentas gratuitas (Expo, Sentry, hosting, Postgres); monorepo, CI, entornos local, staging y prod, Postgres y migraciones, esqueleto de la API con health y versión mínima, contrato y cliente tipado, Sentry y logs, tokens de diseño, navegación vacía, i18n | — | la app vacía de staging llama a la API de staging, y el CI falla si se rompe una frontera entre módulos |
| 1 | Cuenta | `identidad`, `perfil`, `soporte-legal`, correo de `notificaciones` | 24–28, 47–49, 81, 83–84, 88–93, 108–113, 123–126 | registro, login con correo, Apple y Google, verificación, recuperación, perfil, ajustes, borrar cuenta y descargar datos funcionan de principio a fin |
| 2 | Mis viajes | `viajes`, `lugares` | 1–3, 16–17, 20, 40, 44, 52, 69, 71, 76, 78, 96, 106–107, 142–143 | crear un viaje con itinerario; Timeline y Hoy en la zona horaria del destino |
| 2b | Retoque visual | componentes de `@app/ui` sacados de los bocetos (cabeceras, tarjetas, pestañas, etiquetas, iconos, listas); sin funcionalidad nueva | los de las fases 0–2 | cada pantalla existente se parece a su boceto (captura junto al boceto) y el usuario lo aprueba en el iPhone; desde la fase 3, cada pantalla nueva se hace fiel al boceto |
| 3 | Grupo | `grupo`, notificaciones dentro de la app, enlaces de invitación con web mínima (diseño: `docs/superpowers/specs/2026-12-22-fase-3-grupo-design.md`) | 21, 39, 44, 70, 72, 77, 85–87, 145 | invitas a alguien, con o sin cuenta, y ves sus cambios al recargar |
| 4 | Gastos | `gastos`; rol Solo gastos y unir fichas sin cuenta en `grupo`; barra del viaje | 4, 22–23, 45–46, 79, 116, 128, 144 | saldos correctos con varias divisas, liquidación y escaneo de ticket (si pasa la prueba) |
| 5 | Cartera, fotos y sin conexión | `cartera`, `medios`, modo sin conexión | 7, 19, 65, 115, 135, 141 | un viaje entero funciona sin red y se sincroniza al volver |
| — | **Hito: beta cerrada** [aplazada, sin fecha] | nombre definitivo, identificador de la app y dominio; Apple Developer y Google Play Console (primer gasto); TestFlight y prueba interna de Google Play; política de privacidad publicada; notificaciones push con build propia, dominio con enlaces universales y tiempo real si hace falta (aplazados de la fase 3 por coste cero); resumen de saldos por enlace para las personas sin cuenta, con su dominio (§7.9, aplazado de la fase 4) | — | personas reales usan la app en viajes reales y hay una lista priorizada de lo que aprendimos |
| 6a | Planes gratis con fotos y vídeos (diseño: `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md`). Hecha en código; pendiente de la prueba en el móvil y del despliegue | `planes`, `guardados`, ampliación de `medios`: fotos y vídeos de planes y viajes, itinerario con fotos y diario | los de su diseño | publicar, revisar, descubrir, buscar, guardar y usar un plan en un viaje |
| 6c | Menos fricción (diseño: `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`). Sale del estudio de UX del 29 dic 2026. Hecha en código; pendiente de la prueba en el móvil y del despliegue. El caso del estudio son 20 toques contados en el flujo de Maestro, pendiente de ejecutarlo en un móvil; vale si los tramos del viaje son paseos cortos o el autor ya tiene otros planes (si no, 21) (`docs/fases/fase-6c-checklist.md`) | Ampliación de `medios`, `planes`, `guardados` y `viajes`: las fotos del viaje en un solo sitio, cola de subidas, corregir lo subido, publicar en menos pasos con la pregunta de personas, corregir un plan rechazado, usar planes empezando por la fecha y el Plan del viaje con cabecera de foto | Los de la 6a | Añadir una foto desde la parada en 3 toques, publicar el caso del estudio en 20 toques o menos, no perder lo escrito al volver atrás y ninguna foto con personas sin preguntar. Cierra las pruebas en el móvil de la 6a y sale con la etiqueta `v0.7.0` |
| 6b | Comunidad (diseño: `docs/superpowers/specs/2026-12-30-fase-6b-comunidad-design.md`). Hecha en código; pendiente de la prueba en el móvil y del despliegue (`docs/fases/fase-6b-checklist.md`) | `comunidad`, nuevo: reseñas y valoraciones, denuncias y moderación de lo denunciado, creadores ocultos y avisos de cambio de una parada. El perfil público va en `perfil`, «Plan probado» en `planes` y las listas públicas en `guardados`. «Seguir» a creadores o listas queda fuera hasta que haya avisos push | Los de su diseño: nuevos, 29, 33, 34, 37, 61 y 62; lo que la 6a dejó sin pintar en 5, 6, 9, 36, 99, 105, 122 (NuevaLista), 138, 140 y el visor de fotos | Los 18 criterios de su §7: reseñar con foto, quién no reseña, «Mejor valorados», perfil público, «Plan probado», denunciar y moderar, listas públicas y borrar la cuenta |
| 7 | Planificar | `planificar`, importar reservas y rutas de transporte público dentro de la app (línea, salidas y precio de cada tramo, con el proveedor detrás de un puerto; primera opción: HERE Public Transit con su plan gratuito) | 12–15, 18, 120 | destinos y fechas, afiliados de vuelos y alojamiento, importar desde correo o PDF |
| 8 | Creadores y cobros | `creadores` | 30, 55–58, 74–75 | un creador da de alta su cuenta de cobros (Stripe Connect), ve su panel y retira dinero |
| 9 | Venta de planes | `compras`. Requisito decidido por el usuario el 2026-12-30: quien compra un plan se queda con una copia fija de la versión que pagó, fotos incluidas, aunque después el creador borre el plan, quite fotos o borre su cuenta | 31–32, 42, 50–51, 82, 94, 97, 131–132 | comprar un plan, con cuenta o sin ella, recibo y reembolso con garantía de 7 días |
| 10 | Lanzamiento público | tiendas, analítica, ayuda y soporte, rendimiento, revisión de seguridad | 53–54, 64, 66–68, 73, 90, 98, 127–130 | la app está publicada en las dos tiendas |

Cambios respecto al orden anterior del handoff:
- Creadores y cobros va antes que la venta. Con Stripe Connect no se puede vender un plan si su creador no tiene cuenta de cobros.
- El boceto 118 (vídeo del plan) pasa de la fase 5 a la fase 6. Google Fotos, iCloud y el correo de reservas quedan fuera de la fase 5 (fase 7 o beta).
- Se añade la beta cerrada tras la fase 5. Se puede quitar si el usuario no la quiere. El usuario la ha aplazado, sin fecha.
- La fase 6 se parte en 6a y 6b.
- Las cuentas de pago y el dominio quedan en el hito de beta por la decisión de coste cero. Hasta entonces, el iPhone se prueba con Expo Go. Los correos y los universal links solo funcionan de verdad cuando haya dominio.

Las pantallas de estado genéricas (53–54, 98) y los permisos (64, 90) se construyen en la primera fase que las necesite. En la fase 10 solo se repasan.

## 10. Lo que queda al constructor

Se decide en el diseño corto de cada fase, sin volver a este documento salvo que contradiga algo de aquí:
- Fase 0: proveedor de Postgres, hosting de la API, versiones concretas (Node LTS vigente, Expo SDK), y cómo se generan y publican el contrato y el cliente.
- Fase 1: proveedor de auth (candidata Better Auth), proveedor de correo, gestión de sesiones y tokens en el móvil. Riesgo conocido: el plan gratuito de Workers limita el procesador a unos 10 ms por petición, y cifrar contraseñas puede pasarse. Salidas: ajustar los parámetros de cifrado dentro de lo seguro, plan de pago de Workers (unos 5 USD/mes) o mover la API a Node.
- Fase 3: decidido en su diseño. Tiempo real y push aplazados a la beta por coste cero; web mínima en workers.dev.
- Fase 4: tipos de cambio con Frankfurter (BCE); escaneo con Workers AI detrás de `ReceiptOcr`, condicionado a la prueba con 20 tickets.
- Fase 5: decidido. Proveedor de ficheros R2 por la API; modelo de sincronización y conflictos como §2.5 del diseño de la fase 5 (`docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md`).
- Fase 6: decidido. La revisión es una pantalla de la app para cuentas revisoras; la búsqueda es Postgres detrás de `SearchIndex`.
- Fase 7: afiliados de vuelos y alojamiento; cómo se reciben los correos de reservas.
- Fases 8–9: modelo de comisión, facturación e impuestos de las ventas.
- Cualquier detalle no cubierto aquí, siguiendo las reglas de las secciones 4, 7 y 8.
