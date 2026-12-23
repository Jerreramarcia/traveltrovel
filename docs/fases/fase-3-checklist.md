# Fase 3 · Grupo: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-22-fase-3-grupo-design.md`, §7). Cada casilla lleva su evidencia. Los OK de las pruebas en dispositivo los anota el usuario.

Esta fase hace que un viaje sea de un grupo: se invita con un enlace (con o sin cuenta), los miembros ven y editan según su rol, se puede salir del viaje, hay avisos dentro de la app y se recarga deslizando. Añade el módulo `grupo` y `notificaciones` en la API, el Worker `apps/web` con la página pública del enlace y las pantallas de la app.

## Criterios del spec (§7)

| # | Criterio | Evidencia | OK del usuario |
| --- | --- | --- | --- |
| 1 | Tarea de orden sin cambios visibles (una sola pieza para el botón redondo y para la zona táctil; `useGoBack` en `src/navigation`; lint de Maestro en `ci`) | Tests y `lint:maestro` en verde | |
| 2 | Un viaje anterior a la fase sigue igual para su dueño, ahora organizador | Test de integración de la migración con datos previos | |
| 3 | Invitar a una persona con cuenta | Prueba con dos personas (ver abajo) | |
| 4 | Invitar a alguien sin cuenta | Prueba con dos personas (ver abajo) | |
| 5 | Solo ver: sin botones de editar; la API da 403 o 404 | Tests de API por cada ruta de escritura | |
| 6 | Invitaciones que ya no valen (caducada, regenerada, cancelada, usada, aceptada dos veces) | Tests de casos de uso e integración | |
| 7 | Salir del viaje (viajero, organizador con traspaso, único con cuenta) | Tests de casos de uso | |
| 8 | Borrar una cuenta (viajes compartidos, en solitario, «Antiguo miembro») | Tests de casos de uso de los tres casos | |
| 9 | Notificaciones (avisos, punto de la campana, agrupación de cambios seguidos) | Tests de API y de app | |
| 10 | Vista previa pública mínima, con límite de peticiones; token inventado da 404 | Tests de API y de `apps/web` | |
| 11 | Deslizar para recargar y recarga al volver del segundo plano | Tests de pantalla | |
| 12 | Cada pantalla nueva en `comparar.json` y parecida a su boceto | `pnpm --filter @app/mobile comparar` | |
| 13 | El usuario lo aprueba en el iPhone y el CI está en verde | Pendiente de la prueba y de la PR | |

## Probar en dispositivo (iPhone y Chrome, contra staging, dos personas)

- [ ] 1. Crear cuenta desde una invitación y llegar a «unido» tras los primeros pasos (sin volver a la pantalla de acceso con atrás).
  - OK:
- [ ] 2. Lo mismo con Google, aceptando los términos.
  - OK:
- [ ] Criterio 3: la persona 1 crea el enlace como Viajero y lo comparte; la persona 2 lo abre en la web, lo pega en la app y se une; las dos ven el viaje; la persona 2 añade una parada y la persona 1 la ve al deslizar para recargar.
  - OK:
- [ ] Criterio 4: la persona 2, sin sesión, abre la invitación, crea su cuenta desde ella y termina unida.
  - OK:
- [ ] Criterio 5: con rol «Solo ver» no hay botones de editar.
  - OK:
- [ ] Criterio 6: un enlace caducado, regenerado o cancelado lleva a «Esta invitación ha caducado»; una invitación personal usada no sirve dos veces; aceptar dos veces no duplica al miembro.
  - OK:
- [ ] Criterio 7: un viajero sale y deja de ver el viaje; el organizador pasa el cargo antes de salir; si es el único con cuenta se le ofrece eliminar el viaje.
  - OK:
- [ ] Criterio 8: al borrar una cuenta, sus viajes compartidos pasan a otro organizador con aviso, los de solitario se eliminan y en los demás sale «Antiguo miembro».
  - OK:
- [ ] Criterio 9: los avisos aparecen en Notificaciones, el punto de la campana desaparece al abrir la lista y varios cambios seguidos dan un solo aviso.
  - OK:
- [ ] Criterio 10: la página del enlace muestra solo nombre del viaje, fechas, nombre de pila de quien invita y número de miembros; un token inventado da 404.
  - OK:
- [ ] Criterio 11: deslizar para recargar funciona en las pantallas de viajes, viajeros y notificaciones; al volver del segundo plano se recargan los datos.
  - OK:

## Aplazado a la beta

Fuera de esta fase por decisión del spec (§3 y §6.1):

- Notificaciones push.
- Dominio propio y enlaces universales (los enlaces usan `*.workers.dev`).
- Tiempo real: los cambios se ven al recargar.
- El rol «Solo gastos».
- El resumen por enlace de las personas sin cuenta.
- Invitar por correo o SMS y expulsar a miembros con cuenta.

## Decisiones de la ejecución

1. El método `deleteByOwner` de viajes se retira en la tarea de salir/borrar cuenta, junto con su suscripción, para que cada tarea quedara en verde y el borrado de cuenta siguiera funcionando entre medias.
2. Al eliminar un viaje se borran sus participantes e invitaciones (lo pide el spec); `grupo` se suscribe al evento de viajes para hacerlo.
3. La web tuvo un tipo local de la vista previa hasta tener el contrato real de la API; luego se cambió a `@app/contracts`.
4. Todo suscriptor nuevo a eventos publicados tras confirmar captura y registra sus errores sin relanzarlos: el bus es síncrono y un fallo daría un 500 tras una escritura ya guardada.
5. Al añadir una parada en carrera, un viewer que reenvía un id existente sigue recibiendo 403 y no un 201.
6. Deslizar para recargar se hizo antes que las pantallas de grupo; viajeros y notificaciones lo usan desde que se crean.
7. Los límites de peticiones de la vista previa y de aceptar van por IP y por perfil, no por token: cada intento de adivinar es un token distinto y la defensa real son sus 128 bits.
8. Unirse de nuevo tras salir reactiva la fila con una actualización condicional, para no duplicar el aviso de «se une» con un doble toque; la recuperación tras un fallo no tapa el error original y solo se reintentan los errores que no son del dominio.
9. Por protección de datos entran en la ronda de arreglo: anonimizar dentro de la transacción en la rama huérfana, borrar los viajes sin participantes al borrar la cuenta y registrar el tipo de error por viaje.
10. Deslizar para recargar solo está en las seis pantallas previstas, no en formularios ni confirmaciones, para no recargar a mitad de edición.
11. El contrato público generaba `Invitation` como nulable; se corrigió en `packages/contracts` en lugar de ocultarlo con un cast.
12. «Salir del viaje» va entre Archivar y Eliminar, como en el boceto de la ficha, y la ficha recibe esa fila como propiedad (`viajes` no importa `grupo`).
13. En la pantalla de viajeros: sin cancelar la recarga en curso, «Copiado» solo si se copió, chips y botones desactivados con la mutación en vuelo y pendientes antes que personas sin cuenta (como el boceto).
14. El texto de la web dice «Mis viajes › Nuevo viaje › Unirme con un enlace», porque la opción vive en Nuevo viaje.
15. Tras aceptar o rechazar se borra la vista previa en caché y la «y» de «unido» va a traducciones.
16. «Marcar como leído» acepta un límite opcional (`upTo`, la fecha del aviso más nuevo mostrado) y se repite tras recargar; la caché de avisos se borra al cerrar sesión. Así no se borra el punto de los avisos nuevos al reabrir con caché.

## Pendiente / revisar

Menores que salieron en las revisiones y se dejaron fuera a propósito.

### API de viajes y grupo

- Si falla un suscriptor tras confirmar, el error se propaga como 500 (los nuevos ya lo capturan).
- Un viaje puede quedar huérfano si falla el alta del organizador sin id del cliente.
- Actualizar un viaje publica el aviso de cambio incluso con cambios vacíos.
- Archivar, reabrir y eliminar, y también editar el viaje y el plan, comprueban el rol antes de abrir la transacción y fuera del bloqueo: con una sola conexión por petición no se puede preguntar a `grupo` desde dentro (se colgaría; lo comprueba `app.int.test.ts`).
- El listado de viajes consulta el rol uno a uno.
- El doble de pruebas `fake-trip-membership.ts` vive en una carpeta de producción (`fake-trip-membership.ts`).
- El 403 no está documentado en el OpenAPI de viajes.
- La tabla de participantes no tiene índice general por viaje (tablas pequeñas).
- El TTL de invitaciones está duplicado entre dominio y contratos.
- Traspasar el cargo captura cualquier error y lo devuelve como 409; debería relanzar salvo conflicto de unicidad.
- Si falla eliminar el viaje en la rama huérfana, queda un organizador anonimizado activo.
- Aceptar entre medias de una decisión huérfana puede borrar al miembro nuevo.
- Un doble toque en «Salir» puede dar 404 al segundo.
- Falta un test de la ruta de rechazar el enlace general (204).
- El doble de memoria no serializa escrituras fuera de transacción.
- La comprobación de token y sesión está repetida en tres sitios.

### Notificaciones

- La agrupación de avisos de cambios no es atómica; en una carrera podría salir un aviso duplicado (comentado en el código).
- La marca de leído fallida no se reintenta en la misma visita.
- El límite `upTo` supone que `createdAt` viene de un `Date` de JS (único escritor hoy).
- Test de preflight de CORS sin comprobar 204 ni métodos.

### Web y despliegue

- El smoke de la web va antes del de la API en `deploy.yml`.
- Desplegar producción en un momento tranquilo: un viaje creado por el Worker viejo entre la migración y el despliegue se quedaría sin participante.
- `/health` y los 500 salen sin cabeceras de seguridad.
- El build usa `--env=""`.
- El degradado de la página usa colores fuera de la paleta.
- `@app/contracts` es dependencia de ejecución de la web aunque solo se usan tipos.

### App

- Pantallas de identidad con imports duplicados del mismo módulo.
- Aceptar siendo ya miembro con un error distinto de 404 o 410 muestra un error genérico (hoy la API no lo devuelve).
- Volver desde «unido» por `/unirme` cae en Nuevo viaje.
- Sin test del camino de términos de Google con invitación, del cambio de cuenta en el reinicio de marcadores ni de que el destino sigue sin usar mientras carga el perfil.
- Salir: un sucesor que ya salió da error genérico; faltan tests de último miembro con cuenta y de sucesor ausente; el 404 al salir no invalida la caché; sin indicador de carga de candidatos; el prefijo de claves `["grupo", id]` está escrito a mano; «Listo» sin parámetros muestra un nombre vacío.
- Invitar: `fontSize` literal en `parts.tsx`; `GroupFailure` duplica `ApiFailure`; sin RED de `Button` accent.
- Deslizar para recargar: un refetch que lance de forma síncrona dejaría el indicador pegado (latente); el mock de `expo-router` está copiado en 12 tests; faltan tests de que los formularios no llevan recarga y del listado con una petición en vuelo.
- Números fijos del punto de la campana (comentados, vienen del boceto).
- Un jest de un solo archivo cuelga sin `--forceExit` (manejador previo).
- `LargeTitle` tiene una cuarta copia del cálculo de zona táctil; `CircleIconButton` añade opacidad 0.5 en deshabilitado, sin uso.

## Despliegue

- Esta fase cambia API (migraciones nuevas de `grupo` y `notificaciones`), contrato `/v1` (solo se añade), el Worker nuevo `apps/web` y la app.
- Tras el merge a `main`, el despliegue a staging de la API y la web debe terminar en verde con su prueba de humo.
- Etiquetar `v0.4.0` despliega producción: solo con el sí explícito del usuario.
- CORS solo en local y staging; en producción nunca.

## Tests

- [x] `pnpm test` en verde: `@app/api` 647, `@app/mobile` 498 (77 suites), `@app/ui` 95 (17 suites), `@app/contracts` 60, `@app/web` 14, `@app/shared` 32, `@app/boundaries` 18.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` (639 módulos), `pnpm format:check` y `pnpm build` en verde.
- [x] `pnpm --filter @app/api test:int` contra un Postgres desechable de Docker (tras migrar): 103 pasan, 1 omitido.
- [x] `check:maqueta` tras `build`: ni la cadena centinela ni 117 literales de la maqueta aparecen en el bundle.
- [x] `lint:maestro`: 3 flujos correctos.
