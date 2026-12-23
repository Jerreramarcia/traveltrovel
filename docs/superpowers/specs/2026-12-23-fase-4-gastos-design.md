# Fase 4 · Gastos: diseño

- Fecha: 2026-12-23
- Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7.4, §7.6, §7.8, §9 fila 4 y §10) y de `docs/superpowers/specs/2026-12-22-fase-3-grupo-design.md`, que dejó tres cosas para esta fase. Esos documentos siguen siendo la fuente de verdad. Este solo fija las decisiones abiertas de la fase 4 y cambia lo que dice el §8.
- Bocetos:
  - 4 (Gastos), 22 (Añadir gasto), 23 (Saldos), 45 (Detalle del gasto), 46 (Liquidar), 79 (Pago registrado), 116 (Eliminar gasto), 128 (Ayuda de gastos) y 144 (Escanear ticket);
  - además, 21 (Invitar, para el rol «Solo gastos») y la barra inferior del viaje de los bocetos 2, 3 y 4.

  Están en `disenos/*.dc.html`, sin seguimiento en git. El 117 que cita el spec de arquitectura es «Salir de la app» y no tiene que ver con gastos; la pantalla de eliminar es la 116.

## 1. Qué es y por qué

Hoy un grupo planea el viaje junto en la app, pero lleva las cuentas aparte, en otra app o en una nota. En esta fase el grupo apunta los gastos del viaje y los reparte, también con las personas sin cuenta. La app calcula quién debe a quién y registra cuándo alguien paga. Funciona con varias divisas, y un ticket se puede escanear para rellenar el gasto. Así todo queda junto al plan del viaje.

La fase empieza con una tarea de orden del código y del CI que el usuario acordó al cerrar la fase 3.

## 2. Objetivos

1. **Orden** (primera tarea, sin cambios visibles en la app):
   - **Deuda de la fase 3** (lista completa en `docs/fases/fase-3-checklist.md`, pendientes):
     - la cuarta copia del cálculo de zona táctil en `LargeTitle` pasa a usar `hitSlopTo44`;
     - `GroupFailure` deja de duplicar `ApiFailure`;
     - la tercera copia de verify+requireAuth se une a las otras;
     - se quita el N+1 de roles en `listTrips`;
     - `fake-trip-membership` sale de la carpeta de producción;
     - `check:maqueta` en local compila antes, o avisa si `dist` está viejo.
   - **CI:**
     - `ci.yml` se parte en trabajos en paralelo: comprobaciones rápidas, tests, integración con Postgres, y build con las comprobaciones de generados;
     - caché de Turborepo con `actions/cache`, sin cuenta externa, declarando en `turbo.json` los `env` y `outputs` de cada tarea;
     - se busca y se cierra el handle abierto que hace que jest no termine, en vez de taparlo con `--forceExit`.
     - El ruleset `main-protegida` exige hoy el check `ci`; tiene que seguir protegiendo lo mismo después de partirlo.
   - **Regla nueva:** los tests de integración montan la API como en producción, con `createApp` y todos los repos Drizzle sobre un `createDb` con `max: 1`, como `apps/api/src/app.int.test.ts`. Cada flujo nuevo de esta fase tiene un caso ahí.
2. **Barra del viaje** [decidido por el usuario: opción 1]:
   - Dentro de un viaje hay una barra inferior propia con **Plan · Hoy · Gastos**, como en los bocetos 2, 3 y 4, con el mismo estilo de cápsula flotante solo con iconos que la barra principal (decisión de la 2b).
   - Plan es el itinerario actual (`viajes/[tripId]`), Hoy es la pantalla Hoy que ya existe (`viajes/[tripId]/hoy`) y Gastos es nueva.
   - Cartera llega en la fase 5 y no se muestra.
   - «Atrás» desde cualquiera de las tres vuelve a Mis viajes. Hay tests de navegación que lo comprueban.
3. **Gastos** (4), sin presupuesto [decidido por el usuario: «presupuesto por ahora no»]:
   - total gastado del viaje y «Hoy llevas X»: lo que ha gastado todo el grupo hoy, en la moneda del viaje. «Hoy» es el día del móvil: la app manda su zona horaria y la API cuenta los gastos con `spent_at` dentro de ese día [decisión de Claude: el boceto lo pone junto al total del viaje y lo compara con la estimación del plan, que es de todo el grupo];
   - tu saldo, «Te deben X» o «Debes X», con enlace a Saldos;
   - gastos por categoría: Comida, Actividades, Transporte y Alojamiento;
   - últimos gastos, con la parada y la división si la tienen, y el importe original si es de otra moneda;
   - botón «Añadir gasto».
4. **Añadir y editar un gasto** (22):
   - importe y moneda, descripción y categoría;
   - fecha y hora, por defecto ahora [decisión de Claude: hace falta para el tipo de cambio y para «Hoy llevas»];
   - «Pagado por»: un participante del viaje, con las personas sin cuenta incluidas;
   - «Dividir entre», con dos modos [decidido por el usuario: «también importes exactos»]:
     - **Partes iguales:** marcas quién participa. Los céntimos que sobran van a los primeros de la lista, para que la suma siempre cuadre;
     - **Importes exactos:** escribes cuánto le toca a cada uno. La app avisa si la suma no da el total y no deja guardar hasta que cuadre. La API lo vuelve a comprobar;
   - parada del plan, opcional;
   - «Ticket» abre el escaneo (objetivo 9).
5. **Detalle del gasto** (45) y **Eliminar gasto** (116):
   - quién pagó, la fecha, la categoría, la parada y la parte de cada uno;
   - el importe original y el convertido, con el tipo de cambio usado, si es de otra moneda;
   - «Añadido por Ana · editado por Luis»;
   - Editar y Eliminar. Eliminar pide confirmación y avisa de que los saldos se recalcularán;
   - no sale la frase del boceto «Solo quien añadió el gasto o el organizador pueden editarlo o eliminarlo», porque esa regla no existe (objetivo 7);
   - no sale la sección «Ticket» con la foto, porque las fotos llegan en la fase 5.
6. **Saldos** (23), **Liquidar** (46) y **Pago registrado** (79):
   - total del viaje, tu parte y tu saldo;
   - «Cómo liquidar»: una lista corta de pagos para quedar en paz (§6.4);
   - balance por persona;
   - «Marcar pagado» lleva a Liquidar:
     - cómo se pagó: Efectivo, Bizum o transferencia, u Otro;
     - importe recibido, que se puede bajar para un pago parcial; el resto queda pendiente;
     - el texto del boceto: la app solo registra el pago y no mueve dinero;
   - tras registrarlo sale «Pago registrado» con lo que queda pendiente;
   - un pago registrado por error se puede deshacer desde Saldos [decisión de Claude];
   - **Desde fuera de una deuda** [decisión de Claude, por el objetivo 7]: los bocetos están escritos desde quien cobra («Ana paga a ti», «¿Cómo te ha pagado?»). Cuando la persona no es ninguna de las dos, la fila y Liquidar usan tercera persona: «Ana paga a Luis», «¿Cómo ha pagado Ana?», «Luis ya no tiene pendiente nada de Ana». Quien debe también puede registrar su propio pago, con «¿Cómo has pagado?»;
   - «Recordar a Ana»: le llega un aviso en la campana, como mucho uno al día por cada deuda, es decir, por cada pareja de quien debe y quien cobra, lo mande quien lo mande. Lo puede mandar cualquiera con permiso de gastos. El aviso dice «Recuerda: debes 9,13 € a Luis en Kioto», con el nombre de quien lo manda si no es Luis. No sale para personas sin cuenta;
   - «Exportar resumen» abre el menú de compartir del móvil con un resumen en texto: total, lo de cada uno y quién paga a quién. No genera archivo [decisión de Claude, aprobada por el usuario].
7. **Quién puede hacer qué** en los gastos [decidido por el usuario: «no debería ser tan prohibitivo», solo en gastos]:
   - **organizador, viajero y Solo gastos:** apuntan gastos, editan y eliminan cualquiera, aunque no sea suyo, registran y deshacen cualquier pago, mandan recordatorios y exportan;
   - **Solo ver:** ve los gastos y los saldos, y no cambia nada;
   - las personas sin cuenta no entran en la app, pero pagan y participan en gastos.
   - Lo demás sigue como en la fase 3: invitar, archivar, eliminar el viaje y gestionar las personas sin cuenta solo los hace el organizador.
8. **Divisas** [decidido por el usuario: «30 divisas»]:
   - la app admite las divisas que publica el Banco Central Europeo, unas 30, en lugar de las 4 de hoy. La lista vale para todo: la moneda del perfil, el coste estimado de las paradas, los gastos y el viaje;
   - **cada viaje tiene una moneda** para los saldos. Por defecto es la del perfil de quien lo crea y se elige al crear el viaje. Se puede cambiar en Editar viaje mientras no haya gastos ni pagos; después queda fija;
   - un gasto en otra moneda se convierte a la del viaje con el tipo de cambio de su fecha. Ese tipo se guarda con el gasto, así que los saldos no cambian solos con los días;
   - en fin de semana o festivo se usa el último tipo publicado. Si la fecha es posterior al último tipo publicado, se usa el último;
   - al editar un gasto, si cambian el importe, la moneda o la fecha, se vuelve a pedir el tipo; si no, se conserva;
   - **importe cobrado a mano** [decidido por el usuario, por las comisiones de la tarjeta]: en Añadir gasto y al editar, si el importe está en otra moneda, debajo sale «≈ 31,20 € al cambio del día · Cambiar». Con «Cambiar» se escribe lo que se cobró de verdad en la moneda del viaje, por ejemplo 32,10 €. Ese importe es el que cuenta para los saldos, así que la comisión se reparte entre los que participan. Vale igual con el importe escaneado o escrito, y al editar un gasto ya guardado. El detalle muestra «5.000 ¥ · 32,10 € (importe cobrado)» en vez del tipo del día. Si después cambian el importe original, la moneda o la fecha, el importe cobrado se descarta, se vuelve al cambio del día y la app lo avisa.
9. **Escanear ticket** (144):
   - se hace una foto o se elige de la galería;
   - la API lee importe, moneda, comercio y fecha, y la app los enseña como en el boceto, con «Repetir» y «Usar estos datos»;
   - «Usar estos datos» rellena Añadir gasto, donde la persona lo revisa antes de guardar. Escribir a mano siempre funciona;
   - la foto no se guarda en ningún sitio;
   - **antes de construirlo, una prueba** (§6.6): si el modelo no lee bien al menos 15 de 20 tickets, el escaneo se aparta de la fase, se apunta como pendiente y el botón «Ticket» no se muestra.
10. **Rol «Solo gastos»** (21) [decidido por el usuario: «añadirlo ahora»]:
    - ve el plan sin editarlo y hace todo lo de gastos;
    - sale en el selector de rol al invitar y al cambiar el rol de un miembro, con el texto de ayuda correspondiente.
11. **Unir a una persona sin cuenta con su cuenta** (85, «conserva todo») [decidido por el usuario: opción 1]:
    - al aceptar una invitación, si el viaje tiene personas sin cuenta, la app pregunta «¿Eres alguno de estos?», con sus nombres y «No, soy nuevo»;
    - si elige una, esa ficha pasa a ser su cuenta, con el rol de la invitación, y conserva todos sus gastos y saldos;
    - el organizador recibe el aviso «Luis se unió como Luis (sin cuenta)» y lo puede deshacer desde la lista de viajeros. Deshacer devuelve la ficha a «sin cuenta» con su nombre de antes, y la cuenta sigue en el viaje como una persona nueva, sin gastos;
    - la pregunta no sale si esa cuenta ya estuvo antes en el viaje (tiene su propia ficha, §6.2).
12. **Quien se va** [decidido por el usuario: opción 1]:
    - sus gastos y su saldo se quedan en el viaje y sale en los saldos como «Ana (ya no está)». Se pueden registrar pagos con ella;
    - deja de ver el viaje y no puede apuntar nada;
    - si borra su cuenta, sale como «Antiguo miembro», el nombre que ya usa la fase 3.
13. **Ayuda de gastos** (128): la pantalla de ayuda con el texto del boceto. «Escribir a soporte» usa lo que ya exista de soporte.
14. **Avisos nuevos en la campana:**
    - «Ana añadió un gasto: Cena · 60 €», para quien participa en él, sin contar a quien lo apuntó. Varios gastos seguidos de la misma persona se agrupan como `TripPlanChanged`: un aviso por autor, viaje y destinatario cada 30 minutos;
    - el recordatorio de pago (objetivo 6);
    - «Luis se unió como Luis (sin cuenta)», para el organizador (objetivo 11).

    Tocar el aviso abre los gastos, los saldos o los viajeros del viaje, si aún existe.

## 3. No objetivos de la fase 4

- **Presupuesto del viaje** [decidido por el usuario]. El boceto 4 lo enseña; no se hace.
- **«El plan de Marta estimaba»** (4): son planes de la tienda, de la fase 6.
- **La foto del ticket guardada en el gasto** (45): las fotos llegan en la fase 5.
- **Enlace de resumen para las personas sin cuenta** (23): pasa al hito de la beta, con el dominio. Mientras, «Exportar resumen» permite mandárselo por WhatsApp.
- **Cartera** en la barra del viaje: fase 5.
- **Repartir por porcentajes o por partes** («2 partes para Ana»): solo partes iguales e importes exactos.
- **Mover dinero de verdad**, Bizum integrado o pagos dentro de la app.
- **Gastos sin conexión**: la sincronización sin conexión es de la fase 5.

## 4. Antiobjetivos

Aunque funcionara técnicamente, sería un fracaso:
- Que los saldos no cuadren: la suma de todos los balances de un viaje tiene que dar siempre 0 exacto, en céntimos, con cualquier mezcla de divisas, repartos y pagos.
- Que un saldo cambie solo con el tiempo, sin que nadie toque nada.
- Que alguien que no es miembro vea o cambie un gasto, o que un «Solo ver» cambie algo aunque la app le oculte el botón. Se decide en la API.
- Que la foto de un ticket se guarde o se registre en los logs.
- Que el escaneo invente datos sin que la persona los vea: nada se guarda sin pasar por Añadir gasto.
- Que alguien se haga pasar por una persona sin cuenta sin que el organizador se entere.
- Que borrar una cuenta deje su nombre o sus datos en los gastos de otros.
- Que la barra del viaje rompa lo que ya funciona: «atrás» lleva a Mis viajes y los enlaces de los avisos siguen abriendo su pantalla.
- Que las pantallas nuevas no se parezcan a su boceto o reinventen piezas de `@app/ui`.

## 5. Restricciones

- **Coste cero:**
  - tipos de cambio de Frankfurter, gratis y sin clave;
  - escaneo con Workers AI, dentro de la cuota gratuita diaria, con límite por perfil (§6.6);
  - `expo-image-picker` y lo que haga falta para reducir la foto deben funcionar en Expo Go;
  - sin servicios nuevos con claves ni dependencias de pago.
- **Las reglas de siempre:**
  - fronteras entre módulos;
  - TypeScript estricto;
  - TDD;
  - migraciones solo hacia delante;
  - contrato `/v1` con cambios compatibles;
  - toda decisión de acceso en los casos de uso de la API;
  - dinero siempre en enteros de unidades menores, nunca en coma flotante.
- **Proveedores externos:** se prueban desde un Worker de verdad antes de darlos por buenos (`wrangler dev --remote` con un Worker mínimo que no se despliega), por lo que pasó con Photon en la fase 2.
- **Bocetos:** cada pantalla nueva se hace fiel a su boceto con piezas de `@app/ui` y se añade a `comparar.json`. La maqueta gana datos de gastos.
- **Pruebas en el móvil:** con Expo Go contra staging, usando `pnpm exec expo start --tunnel` desde `apps/mobile`, porque la wifi de casa no deja llegar al PC por la red local.
- **Cuenta y repo:** solo la cuenta de GitHub Jerreramarcia. Nada de secretos en el repo. El usuario mergea las PR.

## 6. Cómo se construye

### 6.1 Enfoques considerados

**Dónde se calculan los saldos.** El usuario eligió **A**.

| | Enfoque | Qué cuesta | Decisión |
|---|---|---|---|
| A | La API los calcula en cada petición a partir de los gastos y pagos guardados, con una función pura | Recalcular en cada lectura: milisegundos para unos cientos de gastos | **Sí** |
| B | Guardar los saldos calculados y actualizarlos con cada escritura | Si una actualización falla, las cuentas se descuadran sin que se note | No |
| C | Que la app los calcule desde la lista de gastos | Las reglas del dinero en dos sitios, la app y la API (avisos, resumen) | No |

**Navegación a Gastos.** El usuario eligió la barra del viaje frente a un enlace suelto en el itinerario.

**Escaneo de tickets.** Workers AI frente a un proveedor externo (Google Vision, Mindee, etc.): Workers AI no necesita otra cuenta ni clave y está en la misma plataforma. Se confirma con la prueba de §6.6.

**Tipos de cambio.** Frankfurter, con los tipos del Banco Central Europeo, frente a APIs con clave o con límites gratuitos pequeños (Open Exchange Rates, exchangerate.host).

### 6.2 Módulo `gastos` (API, nuevo)

Ya está previsto en el spec §7.4. Es dueño de su esquema `gastos` en Postgres y referencia a las personas siempre por `participant_id` de `grupo`, nunca por perfil (spec §7.9).

- **Tablas** (los nombres finales los decide el constructor):
  - `expenses`: `id` (UUID v7), `trip_id`, `description`, `category` (`food` | `activities` | `transport` | `lodging`), `amount_minor` y `currency` (lo que se pagó), `rate` (decimal exacto, guardado como texto o `numeric`; nulo si el importe es a mano), `rate_date`, `rate_source` (`provider` | `manual`), `converted_minor` (en la moneda del viaje; con `manual` es el importe cobrado que escribió la persona), `spent_at`, `paid_by` (participante), `stop_id` (opcional, sin clave foránea), `split_mode` (`equal` | `exact`), `created_by` y `updated_by` (participantes), `created_at` y `updated_at`;
  - `expense_shares`: `expense_id`, `participant_id`, `position`, `amount_minor` en la moneda del gasto y `converted_minor` en la moneda del viaje. Las dos partes se calculan una vez al guardar el gasto (§6.4) y se guardan, para que un cambio en la lista de participantes, como volver a unirse o deshacer una ficha reclamada, no mueva ni un céntimo [decisión de Claude, tras la revisión];
  - `settlements` (pagos registrados): `id`, `trip_id`, `from_participant`, `to_participant`, `amount_minor` en la moneda del viaje, `method` (`cash` | `transfer` | `other`), `created_by`, `created_at`. Deshacer un pago borra su fila;
  - `exchange_rates`: tipos por fecha de publicación, para no pedir dos veces el mismo día;
  - `reminders`: la última vez que se recordó cada deuda (viaje, quien debe y quien cobra), para el límite de uno al día.
- **Moneda del viaje:** es un dato del viaje, así que vive en `viajes` (columna nueva en `trips`). En la migración, los viajes que ya existen toman la moneda del perfil de quien los creó, o EUR si no la hay. `viajes` pregunta a `gastos` por un puerto si el viaje tiene gastos o pagos, antes de dejar cambiarla.
- **Acceso:** `gastos` pregunta a `grupo`, a través de su `index.ts`, el rol de la persona y la lista de participantes del viaje (activos, sin cuenta y los que se fueron). Si hace falta, `grupo` amplía `TripMembership` o expone una lectura nueva. `gastos` nunca consulta el esquema `grupo`.
- **Casos de uso:**
  - crear, editar y eliminar un gasto;
  - listar los gastos de un viaje y ver uno;
  - resumen de Gastos (totales, hoy, por categoría, tu saldo);
  - saldos y la lista de pagos;
  - registrar y deshacer un pago;
  - recordar un pago;
  - texto del resumen para exportar, o los datos para que la app lo componga (lo decide el constructor);
  - leer un ticket.
- **Validaciones en la API:**
  - el pagador y todos los participantes del reparto son participantes del viaje. Pueden haber salido del viaje si el gasto ya existía y no se cambia esa parte; uno que ya se fue no se puede añadir a un gasto nuevo [decisión de Claude];
  - en importes exactos, la suma de las partes es igual al importe;
  - al menos una persona en el reparto;
  - importe mayor que 0;
  - un pago va entre dos personas distintas del viaje y su importe es mayor que 0. Puede ser mayor que la deuda actual, y entonces el saldo se invierte [decisión de Claude: así se puede corregir un error sin bloquear a nadie].
- **Eventos:**
  - publica `gastos.ExpenseAdded` para los avisos, y lo que haga falta para el recordatorio;
  - se suscribe a `viajes.TripDeleted` y borra los gastos, pagos y recordatorios del viaje;
  - con `identidad.AccountDeleted` no necesita hacer nada: el participante se anonimiza en `grupo` y los gastos solo guardan su id.
- **Exportación de datos:** `gastos` aporta los gastos en los que la persona pagó o participó, y sus pagos.
- **Límites de peticiones:** leer un ticket, por perfil (§6.6); recordar, por la regla de uno al día.

### 6.3 Cambios en `grupo`

- **Rol nuevo** «Solo gastos» en `participants.role`, con el nombre en código que decida el constructor. `viajes` lo trata como lectura y `gastos` como escritura.
- **Reclamar una ficha sin cuenta** (objetivo 11):
  - aceptar una invitación admite, opcionalmente, el id de una persona sin cuenta activa del viaje. Si viene, esa fila gana el `profile_id`, el rol de la invitación y el nombre de la cuenta, y se guarda el nombre que tenía para poder deshacer;
  - la vista previa de la invitación, solo con sesión iniciada, lista las personas sin cuenta del viaje (nombre y nada más) para la pregunta. La vista previa pública sin sesión no las enseña;
  - deshacer, solo el organizador: la fila vuelve a ser sin cuenta, con su nombre de antes, y se crea una fila nueva para la cuenta con el mismo rol;
  - publica un evento para el aviso al organizador;
  - aceptar sigue siendo idempotente.
- **Antiguo miembro:** se sigue anonimizando igual. Si la ficha venía de una persona sin cuenta, también se borra el nombre guardado para deshacer.

### 6.4 Cómo se calculan los saldos

Es una función pura en el dominio de `gastos`, sin base de datos, con tests exhaustivos (tabla de casos y propiedades: la suma de balances es 0, el orden de los gastos no cambia el resultado). El reparto de cada gasto (pasos 1 y 4) se calcula al guardarlo y queda guardado; los saldos (pasos 2 y 3) se calculan en cada lectura a partir de esas partes.

1. **Conversión de cada gasto:** `converted_minor` es el importe por el tipo, redondeado a la unidad menor de la moneda del viaje (mitad hacia arriba). Las partes convertidas se reparten de `converted_minor` en proporción a las partes originales; los céntimos que sobran del redondeo van a los primeros de la lista. Así la suma de partes convertidas es siempre igual a `converted_minor`.
2. **Balance de cada persona** = lo que pagó (convertido) − su parte (convertida) + pagos que hizo − pagos que recibió.
3. **Lista de pagos para quedar en paz:** el que más debe paga al que más le deben, y se repite. Da como mucho una persona menos que las que hay y siempre el mismo resultado: en un empate, va primero el `participant_id` menor, que no cambia nunca.
4. **«Los primeros de la lista»** es el orden en que salen las personas en «Dividir entre» al guardar el gasto, que es el de los participantes por fecha de entrada. Ese orden se guarda en `position`, así que cambios posteriores en la lista no afectan. La app usa el mismo orden para enseñar el reparto mientras se escribe; la API es la que guarda el resultado.
5. **Unidades menores:** según ISO 4217 (EUR 2, JPY 0, etc.), en la lista de divisas de `@app/shared`.

### 6.5 Tipos de cambio (`ExchangeRates`)

- Puerto `ExchangeRates` con `rateOn(date, from, to)`. El adaptador usa Frankfurter y guarda en `exchange_rates` cada día que pide.
- Antes de construirlo, se prueba desde un Worker con `wrangler dev --remote` que Frankfurter responde desde Cloudflare.
- Si el proveedor no responde: un gasto en la moneda del viaje se guarda igual. Uno en otra moneda da un error claro, «No hemos podido obtener el tipo de cambio. Prueba en un momento, o escribe lo que te cobraron», y la app deja reintentar o poner el importe cobrado a mano (objetivo 8) sin perder lo escrito.
- Con importe a mano no se llama al proveedor.
- En los tests, un adaptador en memoria con tipos fijos.

### 6.6 Escanear tickets (`ReceiptOcr`)

- **Prueba previa** [decidido por el usuario], la primera tarea del escaneo:
  - unos 20 tickets del conjunto público CORD (CC BY 4.0), descargados a una carpeta temporal fuera del repo y borrados al terminar;
  - un script desechable que los manda al modelo de visión de Workers AI y compara con los datos correctos del conjunto;
  - pasa si el importe total es correcto en al menos 15 de 20. El resultado y el modelo elegido se apuntan en el checklist de la fase;
  - si no pasa, se aplica el objetivo 9: el escaneo sale de la fase.
- **Puerto** `ReceiptOcr` con `read(image) → { amountMinor, currency, merchant, date }`, con cada campo opcional, porque el modelo puede no leer alguno. El adaptador usa el binding de Workers AI y pide la respuesta en JSON. El modelo lo fija la prueba.
- **La app** reduce la foto antes de enviarla. El tamaño máximo lo decide el constructor, dentro de lo que acepta el modelo.
- **La API** no guarda la imagen ni la escribe en logs ni en Sentry.
- **Límite:** unos 20 tickets al día por perfil, para no agotar la cuota gratuita. El número exacto lo decide el constructor según la cuota y lo que gaste cada lectura en la prueba.
- En los tests, un adaptador en memoria.

### 6.7 La app

- **Feature nueva** `src/features/gastos`, con su `index.ts`, que puede usar viajes, grupo, identidad y sistema (regla `mobile-feature-public-api`).
- **Barra del viaje:** un layout de pestañas en `app/viajes/[tripId]/` con Plan, Hoy y Gastos. Las demás pantallas del viaje (ficha, parada, día, etc.) siguen apiladas encima. El constructor decide la forma exacta con Expo Router, cuidando que:
  - «atrás» desde las pestañas vuelva a Mis viajes;
  - los enlaces que ya existen (avisos, invitación aceptada, crear viaje) sigan abriendo su pantalla;
  - la barra principal de la app no se vea a la vez.
- **Rutas nuevas:** gastos, añadir y editar gasto, detalle, eliminar, saldos, liquidar, pago registrado, escanear y ayuda. Los nombres los decide el constructor.
- **Permisos en la app:** oculta lo que tu rol no permite (un «Solo ver» no ve «Añadir gasto» ni «Marcar pagado»). Es comodidad: decide la API.
- **Recargar:** deslizar para recargar en Gastos, Saldos y el detalle, como en la fase 3. Tras guardar o eliminar un gasto, o registrar un pago, se invalidan los gastos y los saldos del viaje.
- **Importes:** se escriben y se muestran con el formato del idioma (coma decimal en español), con la unidad menor de cada moneda.
- **Mensajes:** los textos nuevos van a `es.json`, y a `en.json` solo si ese espacio de nombres ya existe allí.

## 7. Criterios de aceptación

1. **Orden:**
   - la deuda de la lista del objetivo 1 está resuelta;
   - el CI corre en trabajos en paralelo con caché de Turborepo, y una segunda ejecución sin cambios es claramente más rápida;
   - jest termina sin `--forceExit`;
   - `main-protegida` sigue exigiendo todas las comprobaciones.
2. **Barra del viaje:** Plan, Hoy y Gastos cambian de pestaña, «atrás» vuelve a Mis viajes, y los avisos abren su pantalla.
3. **Saldos correctos con varias divisas:** un viaje en EUR con gastos en EUR, JPY y USD, repartos iguales y exactos, y céntimos sobrantes da balances que suman 0 y la lista de pagos esperada. Lo cubren tests de dominio y un test de integración con la API compuesta.
4. **Tipo de cambio fijo:** un gasto guardado conserva su tipo aunque el proveedor publique otros después. Editar la descripción no lo cambia; editar el importe, la moneda o la fecha sí. Un importe cobrado a mano cuenta en los saldos en lugar de la conversión, y se descarta, con aviso, si cambian el importe original, la moneda o la fecha.
5. **Liquidar:** un pago parcial deja el resto pendiente; un pago completo deja a esa persona en 0 y sale en «Pago registrado»; deshacer el pago devuelve el saldo anterior.
6. **Permisos:** organizador, viajero y Solo gastos editan y eliminan gastos ajenos; un «Solo ver» recibe 403 o 404 en cada ruta de escritura de gastos (tests de API por ruta); alguien de fuera del viaje recibe 404.
7. **Quien se va:** sale en los saldos como «Ana (ya no está)», se le pueden registrar pagos y no ve el viaje. Si borra su cuenta, aparece como «Antiguo miembro», sin datos personales.
8. **Unir una ficha sin cuenta:** Luis, sin cuenta y con gastos, crea su cuenta desde una invitación, elige «Luis» y ve sus gastos y su saldo. El organizador recibe el aviso y, al deshacer, Luis queda sin cuenta otra vez, con sus gastos, y la cuenta queda como persona nueva.
9. **Escanear ticket:** la prueba de §6.6 está apuntada en el checklist. Si pasó, un ticket escaneado rellena Añadir gasto y no se guarda nada sin confirmar. Si no pasó, el botón no sale y queda apuntado como pendiente.
10. **Moneda del viaje:** se elige al crear el viaje, se cambia mientras no hay gastos, y queda fija con uno. Los viajes de antes tienen moneda tras la migración (test de integración de la migración con datos previos).
11. **Avisos:** «Ana añadió un gasto» llega a quien participa y se agrupa; «Recordar» llega como mucho una vez al día por pareja; el aviso de ficha reclamada llega al organizador.
12. Cada pantalla nueva está en `comparar.json` y se parece a su boceto, salvo las piezas de otras fases.
13. El usuario lo aprueba en el móvil y el CI está en verde.

## 8. Cambio al spec de arquitectura

- En el §9, la fila 4 queda: módulos «`gastos`; rol Solo gastos y unir fichas sin cuenta en `grupo`; barra del viaje»; «termina cuando»: «saldos correctos con varias divisas, liquidación y escaneo de ticket (si pasa la prueba)». Bocetos: 4, 22–23, 45–46, 79, 116, 128 y 144.
- En el §7.9, el resumen de saldos por enlace para las personas sin cuenta pasa al hito de la beta, con el dominio.
- En el §10, la fase 4 queda: «tipos de cambio con Frankfurter (BCE); escaneo con Workers AI detrás de `ReceiptOcr`, condicionado a la prueba con 20 tickets».

## 9. Lo que queda al constructor (el plan)

- El reparto en tareas. La tarea de orden va primero, y la prueba de tickets es la primera del escaneo.
- Si se trabaja en dos líneas en paralelo, como en la fase 3, y cuáles.
- Los nombres de las rutas, de los endpoints, de los eventos, de las tablas y del rol nuevo, siguiendo los que ya hay.
- Cómo `gastos` obtiene los participantes y roles de `grupo` sin consultar su esquema.
- Cómo se monta la barra del viaje con Expo Router.
- La lista exacta de divisas y sus unidades menores, a partir de lo que publique Frankfurter.
- El modelo de Workers AI, el tamaño máximo de la foto y el límite diario de tickets.
- El texto del resumen para exportar.
- Los datos de gastos de la maqueta.
- Cómo se parte `ci.yml` y qué cachea Turborepo.
- Cualquier detalle no cubierto aquí, siguiendo el spec de arquitectura y las reglas de la 2b.
