# Fase 4 · Gastos: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-23-fase-4-gastos-design.md`, §7). Cada casilla lleva su evidencia. Los OK de las pruebas en dispositivo los anota el usuario.

Esta fase hace que el grupo apunte los gastos del viaje, los reparta (también con personas sin cuenta y en varias divisas), vea quién debe a quién, registre los pagos y pueda escanear un ticket. Añade el módulo `gastos` en la API, el rol «Solo gastos» y unir fichas sin cuenta en `grupo`, la moneda del viaje y la barra propia del viaje (Plan · Hoy · Gastos).

## Criterios del spec (§7)

| # | Criterio | Evidencia | OK del usuario |
| --- | --- | --- | --- |
| 1 | Orden: deuda de la fase 3 resuelta; CI en paralelo con caché (segunda ejecución más rápida); jest sin `--forceExit`; `main-protegida` sigue exigiendo todo | `.github/workflows/ci.yml` y ejecuciones comparadas (tabla de «Tests») | |
| 2 | Barra del viaje: Plan, Hoy y Gastos cambian de pestaña, «atrás» vuelve a Mis viajes, los avisos abren su pantalla | `apps/mobile/src/navigation/trip-tabs.test.tsx` | |
| 3 | Saldos correctos con varias divisas (EUR, JPY y USD, repartos iguales y exactos, céntimos sobrantes; balances suman 0) | `apps/api/src/modules/gastos/domain/balances.test.ts` y `apps/api/src/app.int.test.ts` (API compuesta, balances que suman 0) | |
| 4 | Tipo de cambio fijo: se conserva al editar la descripción; cambia al editar importe, moneda o fecha; el importe cobrado a mano cuenta en los saldos y se descarta con aviso si cambian importe original, moneda o fecha | `apps/api/src/modules/gastos/application/expense-use-cases.test.ts` y `apps/api/src/app.int.test.ts` | |
| 5 | Liquidar: pago parcial deja el resto; pago completo deja a 0 y sale en «Pago registrado»; deshacer devuelve el saldo anterior | `apps/api/src/modules/gastos/application/settlement-use-cases.test.ts` y `apps/api/src/app.int.test.ts` | |
| 6 | Permisos: organizador, viajero y Solo gastos editan y eliminan gastos ajenos; «Solo ver» recibe 403 o 404 en cada ruta de escritura; alguien de fuera, 404 | `apps/api/src/modules/gastos/http/routes.test.ts` | |
| 7 | Quien se va: sale como «Ana (ya no está)», se le pueden registrar pagos, no ve el viaje; al borrar la cuenta, «Antiguo miembro» sin datos personales | `apps/api/src/modules/gastos/application/expense-use-cases.test.ts` y `apps/api/src/modules/grupo/account-deleted.test.ts` | |
| 8 | Unir una ficha sin cuenta: Luis crea su cuenta desde una invitación, elige «Luis» y ve sus gastos y su saldo; el organizador recibe el aviso; al deshacer, Luis vuelve a no tener cuenta con sus gastos y la cuenta queda como persona nueva | `apps/api/src/modules/grupo/claim-guest.test.ts` y `apps/api/src/app.int.test.ts` | |
| 9 | Escanear ticket: la prueba está apuntada abajo (`ESCANEO = sí`); un ticket escaneado rellena Añadir gasto y no se guarda nada sin confirmar | Sección «Prueba de proveedores», `apps/api/src/modules/gastos/application/receipt-use-cases.test.ts` y `apps/mobile/src/features/gastos/ScanReceiptScreen.test.tsx` | |
| 10 | Moneda del viaje: se elige al crear, se cambia mientras no hay gastos, queda fija con uno; los viajes de antes tienen moneda tras la migración | `apps/api/src/modules/viajes/infrastructure/backfill.int.test.ts` (migración con datos previos) | |
| 11 | Avisos: «Ana añadió un gasto» llega a quien participa y se agrupa; «Recordar» como mucho una vez al día por pareja; el aviso de ficha reclamada llega al organizador | `apps/api/src/modules/notificaciones/http/routes.test.ts` y `apps/mobile/src/features/notificaciones/NotificationsScreen.test.tsx` | |
| 12 | Cada pantalla nueva en `comparar.json` y parecida a su boceto | `pnpm --filter @app/mobile comparar` (`apps/mobile/comparar.json`) | |
| 13 | El usuario lo aprueba en el móvil y el CI está en verde | Pendiente de la prueba y de la PR | |

## Prueba de proveedores (tarea 3)

Prueba desechable hecha el 2026-12-23 con `wrangler dev --remote` (nada desplegado); los scripts y las imágenes no están en el repo.

### Frankfurter desde un Worker

- **Resultado: responde.** Desde un Worker en `wrangler dev --remote`, `https://api.frankfurter.dev/v1/2026-12-18?base=EUR`, `…/v1/currencies` y `…/v1/latest?base=EUR` dieron 200. La fecha de ejemplo trae `rates.JPY` (172,87). Sin clave.
- **Divisas que publica:** 30 más EUR como base. `BGN` (lev búlgaro) **no está**: Bulgaria adoptó el euro. El resto de la lista de la restricción global coincide exactamente.
- **Ruling:** gana Frankfurter, así que `CURRENCIES` pierde `BGN` y queda de 30 divisas: `["EUR","USD","GBP","JPY","AUD","BRL","CAD","CHF","CNY","CZK","DKK","HKD","HUF","IDR","ILS","INR","ISK","KRW","MXN","MYR","NOK","NZD","PHP","PLN","RON","SEK","SGD","THB","TRY","ZAR"]` (las cuatro primeras en el mismo orden). Lo aplica la tarea 5.
- `latest` devolvió la fecha 2026-12-22 al preguntar el 2026-12-23: confirma que el tipo de «hoy» puede ir un día por detrás (foco de revisión 4).

### Lectura de tickets con Workers AI

- **ESCANEO = sí**
- **RECEIPT_MODEL = `@cf/meta/llama-4-scout-17b-16e-instruct`** (no hizo falta el de reserva).
- **Aciertos: 18 de 20** (umbral 15). Conjunto `naver-clova-ix/cord-v2` (CC BY 4.0), split `test`, filas 0 a 20 salvo la 9, que no tiene `total_price`. Total comparado sin separadores. Fallos: fila 4 (verdad 174.600, leyó 200000) y fila 13 (verdad 51.300, leyó 5200). Algunas imágenes devolvieron una divisa distinta de IDR (USD, KRW, VND): el total acertó igual, así que la divisa leída solo es una sugerencia que la persona confirma.
- **Neuronas por lectura:** las da la propia respuesta (`usage.neurons`). Media 42,1; mínimo 21,6; máximo 60,7. Dependen del tamaño de la imagen (788 a 2383 tokens de entrada).
- **RECEIPT_READS_PER_DAY = 20** (sin cambios). 20 lecturas al máximo son unas 1.214 neuronas, el 12 % de la cuota gratuita de 10.000 neuronas al día. Ojo: la cuota es de la cuenta, no por persona. Caben unas 164 lecturas al día en total al peor caso (unas 237 de media), es decir, unas 8 personas agotando su límite. Vale para el estado actual; revisar al abrir la beta.
- **Pendiente (T20 paso 5):** la prueba de arriba usó un script desechable. El formato de petición y de respuesta de `@cf/meta/llama-4-scout-17b-16e-instruct` que usa el adaptador `workers-ai-receipt-ocr.ts` **no se ha verificado todavía contra el servicio real** desde el Worker de staging; lo confirma la prueba de humo (un ticket del conjunto). Lo mismo vale para Frankfurter desde staging (un gasto en JPY).

## Probar en dispositivo (móvil, contra staging, dos personas)

- [x] Criterio 2: Plan, Hoy y Gastos cambian de pestaña y «atrás» vuelve a Mis viajes.
  - Fallo encontrado en el móvil y arreglado en `fase-4-fix-movil`:
    - Hoy y Gastos, al abrirse por primera vez desde la barra, recibían `tripId` undefined: la API veía `/v1/viajes/{tripId}` y salía «Algo ha fallado». Ahora el layout de `(pestanas)` reparte el `tripId` con `useTripTabId`.
    - En una pestaña, la cápsula tapaba «Reintentar». Ahora `StateScreen` acepta `tabs`.
  - OK: usuario, 2026-12-23, con el arreglo cargado por Metro.
- [x] Criterio 3 y 4: un viaje en EUR con gastos en EUR, JPY y USD; los saldos suman 0; un gasto guarda su tipo; un importe cobrado a mano cuenta en los saldos.
  - OK: usuario, 2026-12-23, en el móvil contra staging.
    - 20 USD dan 18,71 EUR al tipo de Frankfurter del 22/12 (`rate_source` provider). Partes de 9,36 y 9,35: el céntimo sobrante va a la primera.
    - 20 USD con 19,00 EUR a mano dan `rate_source` manual, sin tipo; las partes suman 19,00.
    - 22.222 JPY dan 128,57 EUR (unos 172,8 JPY por euro); partes de 11.111 JPY, que son 64,29 y 64,28 EUR.
    - Los saldos suman 0. La caché de tipos queda vacía porque solo guarda fechas pasadas.
- [x] Criterio 5: pago parcial, pago completo y deshacer.
  - OK: usuario, 2026-12-23. En staging quedan pagos en efectivo de 15,00 y 9,35 EUR.
- [ ] Criterio 6 (pendiente, necesita dos personas): con «Solo gastos» se editan gastos ajenos; con «Solo ver» no hay botones de escritura.
  - OK:
- [ ] Criterio 8 (pendiente, necesita dos personas): Luis crea su cuenta desde una invitación, elige su ficha y ve sus gastos; el organizador deshace y Luis vuelve a no tener cuenta.
  - OK:
- [x] Criterio 9: escanear un ticket rellena Añadir gasto y no guarda nada sin confirmar.
  - OK: usuario, 2026-12-23, con una foto de un ticket de internet.
    - Workers AI desde el Worker de staging leyó «MERCADONA S.A.», Comida, 32,68 EUR y el 31/10/2017 a las 09:51, y coincidía con el ticket.
    - Queda verificado contra el servicio real el formato de petición y de respuesta de `@cf/meta/llama-4-scout-17b-16e-instruct`.
    - Decisión del usuario: la fecha leída se guarda aunque caiga fuera de las fechas del viaje, sin aviso.
- [x] Criterio 10: la moneda del viaje se elige al crear y queda fija con un gasto.
  - OK: usuario, 2026-12-23.
- [ ] Criterio 11 (pendiente, necesita dos personas): los avisos de gasto, de recordar y de ficha reclamada.
  - OK:

## Decisiones de la ejecución

Cada línea: decisión — motivo — coste si falla.

1. Frankfurter no publica `BGN`: se retira de `CURRENCIES` (30 divisas) — gana la lista de Frankfurter (Ruling de la tarea 3, Ruling 5) — ninguno.
2. El escaneo entra (`ESCANEO = sí`) con `@cf/meta/llama-4-scout-17b-16e-instruct` y `RECEIPT_READS_PER_DAY = 20`.

### Rulings

1. `Expense` de salida lleva `paidBy: { participantId, name, active }` y cada reparto `{ participantId, name, active, amount, converted }`; la entrada sigue con uuids — el detalle y la edición necesitan el nombre y «(ya no está)» — si la forma cambia, se cambia el contrato antes que la app.
2. `remind` exige saldo < 0 en quien debe y > 0 en quien cobra; no se rastrean deudas por pareja — los saldos son netos (§6.4) — se puede recordar entre dos que no están emparejados en `transfers`; inocuo.
3. El paso 4 de la tarea 2 (tiempos y FULL TURBO) se comprueba en la PR de la fase — no hay PR hasta el final — un fallo de YAML aparece tarde; se mitiga abriendo la PR como borrador pronto.
4. Las tareas 1, 2 y 3 se hicieron en paralelo (T2 en un worktree aparte) — el usuario pidió paralelizar — conflicto en `apps/mobile/package.json`, resuelto al mergear.
5. `CURRENCIES` son 30 (sin `BGN`, Bulgaria usa el euro) — el plan dice que gana Frankfurter — ninguno.
6. La cuota de Workers AI es por cuenta (unas 164 lecturas al día al peor caso); se deja 20 por persona — vale para el estado actual — con muchos usuarios se agota la cuota; el error del proveedor sale como 503 claro.
7. `formatMoney` muestra siempre los decimales de la divisa (`6,00 €`) — los bocetos de gastos lo hacen (`35,00 €`) — los costes de parada pasan de «6 €» a «6,00 €».
8. Un `spender` puede heredar el cargo de organizador (al salir el organizador o al borrar su cuenta), como traveler y viewer — es miembro con cuenta — ninguno.
9. La zona `tz` se valida como IANA en la API; el contrato solo limita la longitud — ya estaba en el plan — ninguno.
10. Iconos de la barra del viaje según los bocetos (`list`, `clock`, `wallet`) y no los del plan — en lo visual mandan los bocetos — ninguno.
11. Crear o editar un gasto no bloquea la fila del viaje: `gastos` no puede (frontera de módulo y sin puertos dentro de la transacción) — se acepta la carrera mínima con el PATCH de moneda, documentada en un comentario, como ya pasa al archivar o borrar — un gasto convertido a la moneda anterior en una ventana de milisegundos.
12. El caso de `app.int.test` «cambiar moneda con gastos -> 409» se añadió con los gastos reales (T11) — antes no había gastos que lo probasen — ninguno.
13. Saldos, Liquidar y Pagado son pantallas de Stack fuera de `(pestanas)` — sus bocetos no muestran la barra, que solo enseña Plan, Hoy y Gastos — ninguno.
14. Al unir una ficha se avisa al organizador (`guest_claimed`) y al resto del grupo con el aviso de «se unió» de siempre — no perder el aviso al grupo — un aviso más.
15. Tras deshacer la unión, la cuenta sigue en el viaje como persona nueva sin gastos; los gastos apuntados mientras estaba unida se quedan en la ficha — spec — ninguno.
16. Las cantidades convertidas de `buildShares` se reparten por resto mayor (suelo y céntimos al mayor resto, empate a la posición menor), no «desde la primera posición» — el ejemplo `[1026,1025,1025]` del plan lo exige y el spec solo fija el primero para el reparto original — ninguno, la suma sale exacta igual. `DomainErrorStatus` gana 422 en `@app/shared`.
17. Todo código que lanza el dominio está en el catálogo del contrato (`UNKNOWN_PARTICIPANT` -> `PARTICIPANT_NOT_ACTIVE`; `SPLIT_EMPTY` y `DUPLICATE_PARTICIPANT` -> `INVALID_REQUEST`, que es el 400 de validación; no existe `VALIDATION`) — la app solo conoce el catálogo — ninguno.
18. `SignedMoneySchema` para saldos (pueden ser negativos; `MoneySchema` tiene `min(0)`) en `Balances.people[].balance` y `ExpensesSummary.myBalance` — hecho en T11; al unir líneas ganan los esquemas generados de la API — ninguno.
19. `canEditPlan` deja editar el plan solo a organizer y traveler, y `canEditExpenses` añade `spender` — la app trata a spender como viewer para el plan y como traveler para gastos — ninguno.
20. Dos fallos visibles se tratan como Important en T16: `Share.share` sin `try/finally` y el destello «Esa deuda ya no existe» al pagar todo — los ve el usuario — ninguno.
21. El destello de error al eliminar un gasto se trata como Important (T17), igual que en T16 — lo ve el usuario — ninguno.
22. `MoneySchema` ya no topa en 10^8, que rompía el IDR: las entradas llegan a 10^12 y los agregados y `SignedMoney` hasta `MAX_SAFE_INTEGER` — solo ensancha, compatible — ninguno.
23. El test de borrado de los gastos de un viaje huérfano (privacidad) se trata como Important — es un dato personal — ninguno.
24. `NotificationDetail.amount` usa `AggregateMoneySchema` (T13) — mismo motivo que el Ruling 22 — ninguno.
25. Un fallo de Workers AI es 503 `RECEIPT_UNAVAILABLE` (código nuevo del catálogo) y no gasta cupo si la lectura no ocurrió — no cobrar una lectura que no se hizo — ninguno.
26. Si la consulta de fichas sin cuenta falla (y no es 410), se muestra el error y se reintenta; no se une como persona nueva — unirse como nuevo en silencio quita la opción de reclamar la ficha — un reintento manual tras un fallo de red.
27. Al borrar una cuenta, su nombre desaparece de todos los avisos, también `detail.subjectName` del recordatorio (acreedor); `PaymentReminded` gana `creditorProfileId` — antiobjetivo de privacidad — un campo en el evento y un método de repositorio (migración 0010).
28. Los hallazgos de la revisión de T20 (pasos 1-3) se arreglan en la misma oleada que la revisión final, con un solo fixer — evita una ronda extra sobre docs que la revisión final también toca — si la revisión final no pidiera arreglos, se despacharía igual un fixer solo para estos.
29. La oleada final arregla los 3 Important y los Minor de tipos parciales de Frankfurter, desbordamiento a 400, `claimedFromName` solo para el organizador, zona horaria `|| "UTC"` y comentario de `rate`; quedan para la beta `receipt_reads` al borrar la cuenta y la ventana NOT NULL del despliegue (apuntado arriba) — los arreglados son baratos y los ve un usuario real, los otros dos no — dos pendientes más en la beta.
30. El reparto por defecto de un gasto incluye a todos los activos, también los «Solo ver» — un «Solo ver» sigue siendo una persona del viaje que puede deber; se puede desmarcar — el usuario tendría que desmarcarlos a mano si no lo quiere (se le pregunta al cerrar).
31. Total del ticket: el prompt pide número plano (punto decimal, sin miles) y `readReceipt` normaliza: un número JSON pasa directo a unidades menores y un texto en una divisa de 0 decimales pierde los separadores de miles `[.,]ddd`; `parseAmount` y sus rulings no cambian — un ticket con formato raro sigue sin importe (se escribe a mano).

## Pendiente / revisar

Pendientes de otras tareas (`minor (deferred)`), por tarea:

- **Tarea 2:** los pasos de setup se copian cuatro veces en `ci.yml` (cabe una acción compuesta).
- **Tarea 4:** `parseAmount` con `"0.500"` en JPY da 500 y `"007"` da 700 (ceros a la izquierda); `stopFields` no recorta `" 0"`; `splitEqually` y `formatAmount` no validan enteros; USD pasa a «US$» en `CurrencyScreen`.
- **Tarea 5:** los tests de contrato no cubren los esquemas de salida (Ruling 1) ni `ExpensesSummaryQuery`; la API debe serializar fechas con `toISOString`; aceptar una invitación sin cuerpo ni `Content-Type` sigue dando 200 (visto en T7); iconos provisionales de `expense_added` y `payment_reminder` (T19); la maqueta fija la moneda del resumen en EUR.
- **Tarea 6:** `backfill.int.test` restaura `NOT NULL` en `afterAll` sin `try/finally` propio; docblock de `updateTrip` mal reflujado; falta el test de que `hasActivity` no se llama si la moneda no cambia.
- **Tarea 7:** sin-cuenta reutiliza `invitationPreviewPerIp` con clave por perfil; sin test que fije `claimedFromName` fuera del export; 409 frente a 404 distingue ficha ocupada.
- **Tarea 8:** un tipo mal formado en `convert` daría 503; el test de propiedad solo genera repartos iguales (añadir exactos y comprobar que `suggestTransfers` deja todo a 0).
- **Tarea 9:** el test de `deleteTripData` no comprueba los recordatorios; falta el borde exacto de 24 h; `updateExpense` sobre un id inexistente difiere entre memoria y Drizzle; la memoria no valida partes duplicadas.
- **Tarea 10:** restos de «31 divisas» en tests y comentarios; `getRates` y `putRates` fuera del `try` (un fallo de caché tumba una respuesta buena); `String(n)` exponencial sin rechazo; sin test de abort durante el cuerpo; validar el formato de `date` en la ruta (T11).
- **Tarea 11:** el rate limit va antes de `loadAccess` (un viewer gasta cupo); `chargedMinor` con la moneda del viaje se ignora en silencio; `stopId` no se valida contra el viaje; adaptador `TripParticipants` en línea en `createApp`; el suscriptor `TripDeleted` traga errores (patrón existente); `summary.ts` suma sin `isSafeInteger`; comentario «400 VALIDATION» en `gastos.ts` (es `INVALID_REQUEST`); comentario duplicado en `routes.test`.
- **Tarea 12:** ~~un total numérico «1.234» es ambiguo~~ (resuelto en la revisión final: el prompt pide número plano y `readReceipt` normaliza, Ruling 31); el timeout no cancela la inferencia (comentario; sigue pendiente); sin `bodyLimit` previo a zod; el rate limit va antes del acceso, como el resto.
- **Tarea 13:** `anonymizeSubject` sin guarda `detail IS NOT NULL AND detail ? 'subjectName'`.
- **Tarea 14:** `ui.tsx` (líneas 297 y 272): `spacing.xl` puede dar un hueco negativo (`Math.max`); los estados de carga y error de Plan y Hoy salen sin `tabs`.
- **Tarea 15:** crear un viaje con el perfil sin cargar muestra EUR pero la API usa la del perfil (desactivar o estado de carga); la pista del 409 no dice que lo demás no se guardó; `useProfile` también al editar.
- **Tarea 16:** faltan tests de «Debes» y «Estás en paz» en Saldos, de las variantes payer y third de Pagado y `SettlementRow`, y de 0 o texto inválido en Liquidar; un viewer por enlace en Liquidar ve «Esa deuda ya no existe»; texto `settled.thirdDone` forzado; `expense()` de la maqueta repite `amount`; mock de `expo-router` duplicado; `openapi.json` cambió -952 líneas al regenerar (revisado al unir con la API); `catch` vacío en `exportSummary` traga el fallo de `loadText`; Liquidar con deuda fijada muestra el importe viejo si otro liquidó (error genérico).
- **Tarea 17:** `dropCharged` en cada pulsación de fecha; `ExpenseFormScreen` tiene 502 líneas (extraer `useExpenseDraft`); el reparto exacto no precarga desde iguales; sin rango razonable de fechas.
- **Tarea 18:** «Usar estos datos» remonta el formulario y pierde lo ya escrito; el JPEG reducido queda en la caché de la app; sin comprobación de montado tras un `await`; color `#6FD3BF` a mano.
- **Tarea 19:** doble toque sin guarda con `ref`; «No, dejarlo así» activo durante `working`; `useClaimableGuests` es una capa sobrante; comentarios de más de 100 columnas; la maqueta no tiene deshacer-unión.

Además:

- ~~**`estimatedCost` de las paradas** mantiene el tope de 10^8~~ Resuelto en la revisión final: usa `MAX_INPUT_MINOR`, como el Ruling 22.
- **Resultado del escaneo (T18):** hay que comprobar en Expo Go cómo se ve el estado con el resultado leído.
- **Prueba en el móvil de la fase 3 con dos personas:** sigue pendiente.
- **Workers AI en staging:** formato de petición y respuesta sin verificar contra el servicio real (ver «Prueba de proveedores»).
- **Cuota de Workers AI:** es de la cuenta; revisar al abrir la beta (Ruling 6).
- **Migración 0006:** pone `trips.currency` NOT NULL y el deploy migra antes de desplegar el Worker: unos segundos en que el Worker antiguo da 500 al crear viaje; desplegar fuera de uso.
- **Borrado de cuenta y tickets:** `gastos.receipt_reads` conserva filas con el `profile_id` de una cuenta borrada: borrarlas en un suscriptor de `AccountDeleted` antes de la beta.
- **Tipos parciales de Frankfurter:** si un día pasado llegó sin alguna divisa, se guarda así para siempre y esa divisa da 503 ese día; volver a pedirlo cuando el registro guardado esté incompleto.
- **Ticket en divisa sin decimales:** `"0.500"` en JPY se lee como 500 (lo mismo que `parseAmount`, tarea 4).

## Despliegue

Pendiente (T20 pasos 4 a 7): PR de `fase-4` a `main`, despliegue automático a staging, prueba de humo (`GET /v1/sistema/estado`, un gasto en JPY y un ticket) y etiqueta `v0.5.0`, solo con el sí del usuario.

## Tests

Tiempos del CI (se rellenan con la ejecución de la PR):

| Ejecución | Trabajo más largo | Total | Notas |
| --- | --- | --- | --- |
| Primera (caché fría) | pendiente | pendiente | |
| Segunda, sin cambios (caché caliente) | pendiente | pendiente | |
