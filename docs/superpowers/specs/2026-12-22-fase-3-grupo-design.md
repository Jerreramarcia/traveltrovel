# Fase 3 · Grupo: diseño

- Fecha: 2026-12-22
- Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7.4, §7.8, §7.9, §7.11, §9 fila 3 y §10). Ese documento sigue siendo la fuente de verdad. Este solo fija las decisiones abiertas de la fase 3 y cambia la fila 3 del §9 (ver §8).
- Bocetos: 21 (Invitar), 39 (Notificaciones), 44 (Ficha del viaje, sección Viajeros), 70 (Salir del viaje), 72 (Invitación recibida), 77 (Has salido), 85 (Crear cuenta y unirme), 86 (Ya estás en el viaje), 87 (Invitación caducada) y 145 (Añadir a alguien sin cuenta). Están en `disenos/*.dc.html`, sin seguimiento en git.

## 1. Qué es y por qué

Hoy un viaje es solo de quien lo crea. En esta fase el viaje pasa a ser de un **grupo**:
- invitas a otras personas con un enlace;
- ellas ven y editan el plan contigo;
- también puedes añadir a gente sin cuenta para que cuente en los gastos de la fase 4;
- cualquiera puede salir del viaje.

Es la base de los gastos compartidos (fase 4) y del álbum común (fase 5).

La fase empieza con una tarea de orden del código que el usuario acordó al cerrar la 2b, para que las pantallas nuevas no copien la deuda que dejó esa fase.

## 2. Objetivos

1. **Orden del código** (primera tarea, sin cambios visibles):
   - `CircleIconButton` en `@app/ui`. Sustituye las 4 copias del botón redondo blanco: `ScreenHeader.back`, `MyProfileScreen.gear`, `StopCardScreen.back` y `DateRangeField.monthButton`.
   - `hitSlopTo44` en `@app/ui`. Sustituye las 3 copias del cálculo: `Button` `compactHitSlop`, y `actionHitSlop` de `ScreenHeader` y de `AuthScreen`.
   - `useGoBack` pasa a `apps/mobile/src/navigation/`.
   - El marco de pantalla (`AuthScreen`), `TextField` y `TextAction` salen de `features/identidad` a un sitio compartido. El constructor decide cuál: `@app/ui` si no dependen de la app, o `apps/mobile/src/ui/` si dependen de router, i18n o sesión.
   - `MyProfileScreen` usa `WithProfile` y deja de repetir sus ramas de carga y error.
   - Lint del YAML de los flujos de Maestro en el job `ci`: que se lean como YAML y que tengan `appId`. Los flujos no se ejecutan en CI.
2. **Viajeros en la ficha** (44): sección «Viajeros · N + M pendientes» con:
   - Tú;
   - los miembros con su rol;
   - las personas sin cuenta, como «Sin cuenta»;
   - las invitaciones personales pendientes;
   - la acción «Invitar».

   «Salir del viaje» se añade a la ficha.
3. **Invitar** (21):
   - **Enlace general del viaje.** Se elige el rol y hay botón «Copiar» y «Compartir», que abre el menú de compartir del sistema. Varios pueden usarlo. Caduca a los 7 días y se puede regenerar, lo que anula el anterior.
   - **«Invitar a una persona».** Se pone un nombre y sale un enlace personal de un solo uso. La invitación aparece como «Pendiente de aceptar» hasta que se usa, con la opción «Reenviar», que vuelve a abrir el menú de compartir. Caduca a los 7 días y se puede cancelar.
   - **Lista «En el viaje · N + M pendientes»**, como la de la ficha.
   - Solo invita el organizador.
4. **Roles:**
   - **Organizador:** el único. Es quien creó el viaje o a quien se lo pasaron.
   - **Viajero:** ve y edita el plan, el viaje y las paradas.
   - **Solo ver:** ve el plan y no edita.
   - Archivar, eliminar, invitar y gestionar a las personas sin cuenta solo los puede hacer el organizador.
   - El organizador puede cambiar el rol de un miembro entre Viajero y Solo ver. [Propuesta de Claude: el boceto 21 elige el rol al invitar, y sin esto un error al invitar no tiene arreglo.]
5. **Recibir una invitación** (72, 85, 86, 87):
   - El enlace abre la **web mínima** (§6.4) y, desde ella, la app. En la app también se puede pegar el enlace con «Unirme con un enlace» desde Mis viajes.
   - En la app, la invitación enseña el viaje, las fechas, quién invita y con quién vas, y ofrece «Unirme al viaje» y «Rechazar invitación».
   - Sin sesión ofrece «Entrar y unirme» y «Crear cuenta y unirme» (85). Al terminar el acceso vuelve a la invitación y une.
   - Al unirse sale «Ya estás en …» (86) con «Ver el viaje».
   - Una invitación caducada, cancelada o usada lleva a «Esta invitación ha caducado» (87).
   - Si ya eres miembro, se abre el viaje directamente.
6. **Añadir a alguien sin cuenta** (145):
   - Se pone un nombre; el correo o el teléfono son opcionales y solo se guardan.
   - La persona sale en la lista como «Sin cuenta».
   - El organizador puede quitarla.
   - Su enlace de resumen de gastos llega en la fase 4.
7. **Salir del viaje** (70, 77):
   - Un miembro sale y ve «Has salido de …».
   - Si eres el organizador y hay otros miembros con cuenta, antes eliges a quién le pasas el cargo.
   - Si eres el único miembro con cuenta, no puedes salir y se te ofrece eliminar el viaje. [Propuesta de Claude: sin nadie que lo organice, el viaje quedaría huérfano.]
8. **Recargar** [decidido por el usuario: «el usuario pueda con el gesto de bajar la pantalla recargar los datos»]:
   - **Deslizar para recargar** en Mis viajes, en las pantallas del viaje (itinerario, Timeline, día, parada, ficha), en los viajeros y en Notificaciones.
   - **Recarga automática** al volver a una pantalla y al volver la app al primer plano.
   - **Sin temporizador.**
9. **Notificaciones dentro de la app** (39):
   - Lista de avisos del grupo:
     - alguien se unió a tu viaje;
     - alguien salió;
     - te nombraron organizador;
     - te cambiaron el rol;
     - alguien cambió el plan de un viaje tuyo;
     - se eliminó un viaje en el que estabas;
     - alguien rechazó tu invitación personal.
   - Se entra por la campana de la cabecera de Descubrir, como en el boceto, con un punto si hay avisos sin leer.
   - Al abrir la lista se marcan como leídos.
   - Tocar un aviso abre el viaje, si aún existe.
   - Los avisos de otras fases que salen en el boceto (gastos, vuelos, ventas, valoraciones) no se hacen.

## 3. No objetivos de la fase 3

- **Notificaciones push.** Expo Go ya no las recibe desde el SDK 53, tampoco en iPhone. Hace falta una app compilada con Apple Developer (99 USD al año), que llega con la beta. [Decidido por el usuario: opción A, todo para la beta.]
- **Dominio y enlaces universales** (`traveltrovel.app/i/…`). Llegan con la beta. Hasta entonces el enlace es de `*.workers.dev`.
- **Tiempo real.** Los cambios se ven al recargar (objetivo 8). El puerto `RealtimeBus` del spec de arquitectura no se construye en esta fase. [Decidido por el usuario: «no necesita que se vea en vivo totalmente».]
- **Invitar por correo o SMS.** Enviar correos propios necesita un dominio y los SMS cuestan dinero. Se invita compartiendo el enlace.
- **Rol «Solo gastos».** No hace nada hasta la fase 4. No se muestra en el selector de rol.
- **Enlace de resumen** para las personas sin cuenta y **unir a una persona sin cuenta con su cuenta nueva** (85, la parte de «conserva todo»). Llegan en la fase 4, cuando hay algo que conservar.
- **Expulsar a un miembro con cuenta.** No sale en los bocetos. Solo se quitan personas sin cuenta.
- Las piezas de otras fases que salen en los bocetos:
  - «Añadir un gasto» en el 86;
  - las líneas de gastos y fotos en el 72 y el 21;
  - «Kioto en 3 días · Plan de…» en la ficha;
  - todo lo de gastos en el 70 y el 77.

## 4. Antiobjetivos

Aunque funcionara técnicamente, sería un fracaso:
- Que alguien que no es miembro de un viaje vea o cambie algo suyo, por cualquier ruta de la API.
- Que un «Solo ver» pueda editar algo, aunque la app le oculte el botón: se decide en la API.
- Que un enlace de invitación sirva para algo más que esa invitación, o que siga valiendo después de caducar, de cancelarse o, si es personal, de usarse.
- Que el borrado de cuenta deje datos personales o viajes huérfanos sin organizador.
- Que la página pública de la invitación enseñe más de lo necesario. Muestra el nombre del viaje, las fechas, el nombre de pila de quien invita y cuántos van. No muestra correos, destino exacto ni paradas.
- Que las pantallas nuevas no se parezcan a su boceto o reinventen piezas de `@app/ui`.
- Que alguien pierda el viaje que ya tenía: todos los viajes de hoy siguen funcionando igual para su dueño, que pasa a ser su organizador.

## 5. Restricciones

- **Coste cero.**
  - Todo cabe en los planes gratuitos actuales: Workers, Neon y EAS.
  - La web mínima es un Worker más en `*.workers.dev`.
  - Sin dependencias de pago ni servicios nuevos con claves.
- **Las reglas de siempre:**
  - fronteras entre módulos;
  - TypeScript estricto;
  - TDD;
  - migraciones solo hacia delante;
  - contrato `/v1` con cambios compatibles;
  - toda decisión de acceso en los casos de uso de la API (spec §7.11);
  - límite de peticiones en los endpoints de invitaciones.
- **Bocetos:** cada pantalla nueva se hace fiel a su boceto con piezas de `@app/ui` (regla de la 2b). Se comprueba con la maqueta y el comparador. Las pantallas nuevas se añaden a `comparar.json` y la maqueta gana datos de grupo.
- **Todo lo nuevo se prueba en el iPhone con Expo Go** y en una segunda cuenta en la app web en Chrome, las dos contra staging (§6.6).
- **Cuenta y repo:** solo la cuenta de GitHub Jerreramarcia. Nada de secretos en el repo. El usuario mergea las PR.

## 6. Cómo se construye

### 6.1 Enfoques considerados

**Cambios de otros miembros.** El usuario eligió **B**.

| | Enfoque | Qué cuesta | Decisión |
|---|---|---|---|
| A | Una sala por viaje con Durable Objects y WebSockets, detrás de `RealtimeBus` | Lo más complejo; hay que cuidar las reconexiones | No |
| B | Recargar con el gesto, al volver a la pantalla y al volver al primer plano | Los cambios no aparecen solos | **Sí** |
| C | Servicio externo (Ably, Pusher) | Otra empresa, otras claves, límites gratuitos pequeños | No |

Una variante de B con un temporizador cada pocos segundos se descartó, porque gasta peticiones aunque nadie mire.

**Push y enlaces bonitos.** El usuario eligió **A**: todo a la beta. La **B**, dejar las push hechas sin poder probarlas en el iPhone, se descartó.

**Cómo llega la invitación** (decisión de Claude): por el menú de compartir del sistema. Se descartó el correo, porque sin dominio no hay remitente propio, y el SMS, porque cuesta dinero.

### 6.2 Módulo `grupo` (API, nuevo)

Ya está previsto en el spec §7.4. Es dueño de su esquema `grupo` en Postgres.

- **`participants`**
  - Campos: `id` (UUID v7), `trip_id`, `profile_id` (nulo si no tiene cuenta), `display_name`, `contact` (correo o teléfono opcional, solo para personas sin cuenta), `role` (`organizer` | `traveler` | `viewer` | `guest`, este último para personas sin cuenta), `joined_at`, `left_at`.
  - Restricciones:
    - un solo organizador activo por viaje;
    - un `profile_id` activo como mucho una vez por viaje.
  - Los que salen guardan `left_at` y no se borran, porque en la fase 4 sus gastos siguen contando (boceto 70). [Propuesta de Claude: el boceto lo pide para los gastos, y así el modelo ya está listo.]
  - Si alguien que salió vuelve a entrar con una invitación, se reactiva su misma fila: se borra `left_at` y toma el rol de la invitación. No se crea otra. [Decisión de Claude: así cada persona tiene un solo `participanteId` por viaje, y los gastos de la fase 4 no se reparten entre dos.] La unicidad del `profile_id` es por viaje, haya salido o no.
- **`invitations`**
  - Campos: `id`, `trip_id`, `kind` (`link` | `personal`), `role`, `invitee_name` (solo en las personales), `token` (único), `created_by`, `expires_at`, `revoked_at`, `used_at` y `declined_at` (estos dos, solo en las personales).
  - El token se guarda en claro. [Decisión de Claude: el organizador tiene que poder copiarlo y reenviarlo otro día (boceto 21). Es un enlace para compartir, caduca a los 7 días y se puede anular; guardarlo cifrado añadiría un secreto por entorno sin proteger nada que importe.]
  - Rechazar una invitación personal la anula (`declined_at`), la quita de pendientes y avisa al organizador. Rechazar el enlace general solo cierra la pantalla. [Decisión de Claude.]
  - Como mucho hay un enlace general vigente por viaje.
  - El token tiene 128 bits aleatorios en base64url.
- **Casos de uso:**
  - crear y regenerar el enlace general;
  - crear, reenviar y cancelar una invitación personal;
  - ver la vista previa pública de una invitación;
  - aceptar y rechazar;
  - añadir y quitar personas sin cuenta;
  - cambiar el rol;
  - pasar el cargo de organizador;
  - salir;
  - listar los viajeros.
  - Aceptar es idempotente: si ya eres miembro, devuelve el viaje.
- **Acceso desde `viajes`:**
  - `viajes` deja de mirar `owner_profile_id`. Define un puerto `TripMembership`, con `roleOf(tripId, profileId)` y `tripIdsOf(profileId)`, que implementa `grupo` y se conecta en la composición de la app.
  - Así `viajes` no importa `grupo` y no hay ciclo.
  - `canAccessTrip` pasa a ser:
    - leer: cualquier rol activo;
    - editar el plan: organizador o viajero;
    - archivar, eliminar e invitar: organizador.
  - `listTrips` devuelve los viajes donde eres participante activo.
- **Migración:**
  - Se crea el esquema `grupo`.
  - Por cada viaje existente se crea su participante organizador a partir de `owner_profile_id`, en la misma migración.
  - `owner_profile_id` se conserva y pasa a significar «quién lo creó». Deja de usarse para el acceso.
- **Borrado de cuenta (`AccountDeleted`):**
  - por cada viaje donde era organizador:
    - si quedan miembros con cuenta, el cargo pasa al que se unió antes, que recibe el aviso «te nombraron organizador»;
    - si no quedan, el viaje se elimina, como hoy;
  - sus participaciones en los demás viajes se marcan como salidas y se anonimizan: `display_name` pasa a «Antiguo miembro», sin `contact`;
  - sus invitaciones pendientes se cancelan.
- **Exportación de datos:** `grupo` aporta sus participaciones y las invitaciones que creó.
- **Eliminar un viaje** borra sus participantes e invitaciones y avisa a los demás miembros.
- **Límites de peticiones:**
  - vista previa pública y aceptar: por IP y por token;
  - crear invitaciones: por perfil.
  - Se usan los bindings que ya existen (ADR 0003) o uno nuevo si hace falta otro periodo.

### 6.3 Notificaciones dentro de la app

- Las guarda el módulo `notificaciones` (spec §7.4), que hasta ahora solo enviaba correo.
- Tabla: `notifications` (`id`, `recipient_profile_id`, `type`, `trip_id`, `actor_name`, `payload` JSON, `created_at`, `read_at`).
- **Quién las genera:**
  - `grupo` y `viajes` publican eventos en el `EventBus` que ya existe: `MemberJoined`, `MemberLeft`, `OrganizerChanged`, `RoleChanged`, `TripPlanChanged` y `TripDeleted`.
  - `notificaciones` se suscribe y crea un aviso para cada miembro activo con cuenta que no sea el autor del cambio.
  - Los miembros se leen a través del `index.ts` de `grupo`.
- **`TripPlanChanged`** (editar el viaje o añadir, cambiar, mover o borrar paradas) se agrupa: un solo aviso por autor, viaje y destinatario cada 30 minutos.
- Endpoints:
  - listar los avisos, paginado;
  - contar los no leídos;
  - marcar como leídos.
- Al borrar una cuenta se borran sus avisos. Su nombre en los avisos de otros pasa a «Antiguo miembro».

### 6.4 Web mínima (`apps/web`, nueva)

- Es un Worker de Cloudflare pequeño, separado de la API: `app-web-staging` y `app-web-production`, en `*.workers.dev`. Se despliega en el mismo workflow que la API, en staging tras el `ci` de main y en producción con la etiqueta.
- **`GET /i/:token`** pinta una página HTML con estilos de los tokens de `@app/ui`:
  - viaje, fechas, quién invita y cuántos van, sacados de la vista previa pública de la API;
  - «Abrir en la app»: abre `<scheme>://invitacion/<token>`. La URL base es una variable del Worker, para poder apuntarla al túnel de Expo Go en desarrollo;
  - el aviso «Si no se abre, copia este enlace y pégalo en la app, en Mis viajes › Unirme con un enlace», con un botón de copiar;
  - si la invitación ha caducado, el mensaje del boceto 87.
- Sin JavaScript de terceros, sin cookies y sin analítica.
- **El enlace que se comparte es el de la web mínima:** `https://app-web-<entorno>.jerreramarcia.workers.dev/i/<token>`. La app sabe sacar el token de ese enlace y de `<scheme>://invitacion/<token>`.
- Cuando haya dominio (beta), solo cambia el host y se añaden los enlaces universales.

### 6.5 La app

- **Rutas nuevas:**
  - `viajes/[tripId]/viajeros`: Invitar y la lista;
  - `viajes/[tripId]/invitar-persona`;
  - `viajes/[tripId]/sin-cuenta`;
  - `viajes/[tripId]/salir`;
  - `viajes/salido`;
  - `invitacion/[token]`: recibida, unido y caducada;
  - `unirme`: pegar un enlace;
  - `notificaciones`.

  Los nombres finales los decide el constructor.
- **Acceso sin sesión:** desde una invitación se va a entrar o a crear cuenta (85). Al terminar se vuelve a la invitación, con `dismissTo`, como en la 2b.
- **Permisos en la app:** la app oculta lo que tu rol no permite. Por ejemplo, un «Solo ver» no ve los botones de editar ni de añadir paradas. Es comodidad: quien decide es la API.
- **Recargar:**
  - `RefreshControl` en los scroll de las pantallas del objetivo 8;
  - `focusManager` de TanStack Query conectado a `AppState`, para recargar al volver al primer plano;
  - refetch al enfocar la pantalla.
- **Mensajes:** los textos nuevos van a `es.json`, y a `en.json` solo si ese espacio de nombres ya existe allí (regla de la 2b).

### 6.6 Cómo se prueba con dos personas

- La persona 1 usa el iPhone con Expo Go contra staging, como hasta ahora.
- La persona 2 usa la app en modo web, sin maqueta, en Chrome contra staging, con otra cuenta.
  - Hace falta que la API de staging admita CORS desde `http://localhost:8081`. Solo en staging, nunca en producción.
  - En web, el almacén seguro es memoria, así que la sesión se pierde al recargar la página. Es aceptable para probar.
- Los flujos de Maestro se ponen al día con las pantallas nuevas que tocan (`viajes.yaml`), aunque no corren en CI.

## 7. Criterios de aceptación

1. La tarea de orden no cambia nada visible:
   - las 4 copias del botón redondo y las 3 del cálculo de zona táctil son una sola pieza cada una;
   - `useGoBack` está en `src/navigation`;
   - el lint del YAML de Maestro corre en `ci`.
2. Un viaje creado antes de esta fase sigue funcionando igual para su dueño, ahora organizador. Lo cubre un test de integración de la migración con datos previos.
3. **Invitar a una persona con cuenta.** La persona 1 crea el enlace como Viajero y lo comparte. La persona 2 lo abre en la web mínima, lo pega en la app y se une. Las dos ven el viaje en Mis viajes, la persona 2 añade una parada y la persona 1 la ve al deslizar para recargar.
4. **Invitar a alguien sin cuenta.** La persona 2, sin sesión, abre la invitación, crea su cuenta desde ella y termina unida al viaje, sin volver a la pantalla de acceso con el botón atrás.
5. **Solo ver.** La app no le enseña botones de editar, y la API devuelve 403 o 404 si intenta editar por su cuenta. Hay tests de API por cada ruta de escritura.
6. **Invitaciones que ya no valen.**
   - Un enlace caducado, regenerado o cancelado lleva a «Esta invitación ha caducado».
   - Una invitación personal usada no sirve una segunda vez.
   - Aceptar dos veces la misma invitación no duplica al miembro.
7. **Salir del viaje.**
   - Un viajero sale y deja de ver el viaje.
   - El organizador pasa el cargo antes de salir.
   - Si es el único con cuenta, no puede salir y se le ofrece eliminar el viaje.
8. **Borrar una cuenta.**
   - Sus viajes compartidos pasan a otro organizador, con aviso.
   - Sus viajes en solitario se eliminan.
   - En los demás viajes aparece como «Antiguo miembro», sin datos personales.
   - Hay tests de casos de uso para los tres casos.
9. **Notificaciones.**
   - Los avisos del grupo aparecen en Notificaciones.
   - El punto de la campana desaparece al abrir la lista.
   - Varios cambios seguidos de una misma persona dan un solo aviso.
10. **Vista previa pública.** Muestra solo el nombre del viaje, las fechas, el nombre de pila de quien invita y el número de miembros. Tiene límite de peticiones. Un token inventado da 404, sin pistas.
11. Deslizar para recargar funciona en todas las pantallas del objetivo 8. Al volver la app del segundo plano se recargan los datos de la pantalla.
12. Cada pantalla nueva está en `comparar.json` y se parece a su boceto, salvo las piezas de otras fases.
13. El usuario lo aprueba en el iPhone y el CI está en verde.

## 8. Cambio al spec de arquitectura

En el §9, la fila 3 queda así:
- módulos: «`grupo`, notificaciones dentro de la app, enlaces de invitación con web mínima»;
- «termina cuando»: «invitas a alguien, con o sin cuenta, y ves sus cambios al recargar».

En el hito de beta se añaden:
- las notificaciones push con una build propia;
- el dominio con los enlaces universales;
- el tiempo real, si hace falta.

En el §10, la fase 3 queda: «tiempo real y push aplazados a la beta, por coste cero; web mínima en workers.dev».

## 9. Lo que queda al constructor (el plan)

- El reparto en tareas. La tarea de orden va primero.
- Los nombres de las rutas, de los endpoints y de los eventos, siguiendo los que ya hay.
- Dónde viven el marco de pantalla, `TextField` y `TextAction` (§2, punto 1).
- Cómo se conecta `TripMembership` en la composición.
- Qué bindings de límite de peticiones se usan.
- Cómo se despliega `apps/web` dentro del workflow actual.
- El HTML de la web mínima.
- Los datos de grupo de la maqueta.
- Cómo nace el participante organizador al crear un viaje. El puerto `TripMembership` solo lee: hace falta un evento o una escritura desde la composición.
- Sustituir el borrado por `owner_profile_id` que hace hoy `viajes` al borrar una cuenta por el traspaso de §6.2, y el orden de los suscriptores del bus de eventos síncrono.
- Crear el módulo `notificaciones` en la API, que aún no existe en el código.
- Cualquier detalle no cubierto aquí, siguiendo el spec de arquitectura y las reglas de la 2b.
