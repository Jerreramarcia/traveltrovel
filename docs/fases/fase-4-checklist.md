# Fase 4 · Gastos: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-23-fase-4-gastos-design.md`, §7). Cada casilla lleva su evidencia. Los OK de las pruebas en dispositivo los anota el usuario.

Esta fase hace que el grupo apunte los gastos del viaje, los reparta (también con personas sin cuenta y en varias divisas), vea quién debe a quién, registre los pagos y pueda escanear un ticket. Añade el módulo `gastos` en la API, el rol «Solo gastos» y unir fichas sin cuenta en `grupo`, la moneda del viaje y la barra propia del viaje (Plan · Hoy · Gastos).

## Criterios del spec (§7)

| # | Criterio | Evidencia | OK del usuario |
| --- | --- | --- | --- |
| 1 | Orden: deuda de la fase 3 resuelta; CI en paralelo con caché (segunda ejecución más rápida); jest sin `--forceExit`; `main-protegida` sigue exigiendo todo | Tests, CI y ejecuciones comparadas | |
| 2 | Barra del viaje: Plan, Hoy y Gastos cambian de pestaña, «atrás» vuelve a Mis viajes, los avisos abren su pantalla | Tests de pantalla | |
| 3 | Saldos correctos con varias divisas (EUR, JPY y USD, repartos iguales y exactos, céntimos sobrantes; balances suman 0) | Tests de dominio y test de integración con la API compuesta | |
| 4 | Tipo de cambio fijo: se conserva al editar la descripción; cambia al editar importe, moneda o fecha; el importe cobrado a mano cuenta en los saldos y se descarta con aviso si cambian importe original, moneda o fecha | Tests de casos de uso e integración | |
| 5 | Liquidar: pago parcial deja el resto; pago completo deja a 0 y sale en «Pago registrado»; deshacer devuelve el saldo anterior | Tests de casos de uso e integración | |
| 6 | Permisos: organizador, viajero y Solo gastos editan y eliminan gastos ajenos; «Solo ver» recibe 403 o 404 en cada ruta de escritura; alguien de fuera, 404 | Tests de API por ruta | |
| 7 | Quien se va: sale como «Ana (ya no está)», se le pueden registrar pagos, no ve el viaje; al borrar la cuenta, «Antiguo miembro» sin datos personales | Tests de casos de uso | |
| 8 | Unir una ficha sin cuenta: Luis crea su cuenta desde una invitación, elige «Luis» y ve sus gastos y su saldo; el organizador recibe el aviso; al deshacer, Luis vuelve a no tener cuenta con sus gastos y la cuenta queda como persona nueva | Tests de casos de uso e integración | |
| 9 | Escanear ticket: la prueba está apuntada abajo (`ESCANEO = sí`); un ticket escaneado rellena Añadir gasto y no se guarda nada sin confirmar | Sección «Prueba de proveedores» y tests de API y app | |
| 10 | Moneda del viaje: se elige al crear, se cambia mientras no hay gastos, queda fija con uno; los viajes de antes tienen moneda tras la migración | Test de integración de la migración con datos previos | |
| 11 | Avisos: «Ana añadió un gasto» llega a quien participa y se agrupa; «Recordar» como mucho una vez al día por pareja; el aviso de ficha reclamada llega al organizador | Tests de API y de app | |
| 12 | Cada pantalla nueva en `comparar.json` y parecida a su boceto | `pnpm --filter @app/mobile comparar` | |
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

## Probar en dispositivo (móvil, contra staging, dos personas)

- [ ] Criterio 2: Plan, Hoy y Gastos cambian de pestaña y «atrás» vuelve a Mis viajes.
  - OK:
- [ ] Criterio 3 y 4: un viaje en EUR con gastos en EUR, JPY y USD; los saldos suman 0; un gasto guarda su tipo; un importe cobrado a mano cuenta en los saldos.
  - OK:
- [ ] Criterio 5: pago parcial, pago completo y deshacer.
  - OK:
- [ ] Criterio 6: con «Solo gastos» se editan gastos ajenos; con «Solo ver» no hay botones de escritura.
  - OK:
- [ ] Criterio 8: Luis crea su cuenta desde una invitación, elige su ficha y ve sus gastos; el organizador deshace y Luis vuelve a no tener cuenta.
  - OK:
- [ ] Criterio 9: escanear un ticket rellena Añadir gasto y no guarda nada sin confirmar.
  - OK:
- [ ] Criterio 10: la moneda del viaje se elige al crear y queda fija con un gasto.
  - OK:
- [ ] Criterio 11: los avisos de gasto, de recordar y de ficha reclamada.
  - OK:

## Decisiones de la ejecución

1. Frankfurter no publica `BGN`: se retira de `CURRENCIES` (Ruling de la tarea 3).
2. El escaneo entra (`ESCANEO = sí`) con `@cf/meta/llama-4-scout-17b-16e-instruct` y `RECEIPT_READS_PER_DAY = 20`.

## Pendiente / revisar

(Se rellena durante la fase.)

## Despliegue

(Se rellena al final de la fase.)

## Tests

(Se rellena al final de la fase.)
