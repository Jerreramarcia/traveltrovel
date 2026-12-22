# Fase 2b · Retoque visual: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-21-fase-2b-retoque-visual-design.md`, §7). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

Esta fase no añade funcionalidad: viste las pantallas existentes con el aspecto de sus bocetos (`disenos/*.dc.html`, que no se commitean), con piezas compartidas en `@app/ui` y un modo maqueta en web para comparar. Las capturas de la comparación viven en `apps/mobile/.comparar/` (ignorada por git); no se suben, como en las fases 1 y 2.

## Visto bueno del iPhone

- [x] Tanda 1 (acceso, primeros pasos, perfil y ajustes).
  - El usuario la probó en el iPhone el 2026-12-22 y dijo «si todo bien».
- [x] Tandas 2 y 3 (Mis viajes y sus pantallas; itinerario, Timeline, parada, añadir sitio, Hoy y estados), con los cambios pedidos después de la prueba (barra flotante, calendario de rango, arreglo de «volver»).
  - El usuario lo probó el 2026-12-22 sobre el commit `6ab5380` y dijo «por ahora todo ok».
- [x] Flujo de acceso tras `fb4e884` (iniciar sesión, crear cuenta, verificar, «Explorar» y primeros pasos ya no dejan formularios ni dos grupos de pestañas en la pila).
  - El usuario lo probó en el iPhone el 2026-12-22 y dijo «si, perfecto el inicio de sesion».

## Pantallas (spec §6)

«Igual» = igual que el boceto salvo las excepciones globales de abajo. Las diferencias concretas de cada pantalla se anotan en la fila. Todas tienen su comparación lado a lado con `comparar` (54 pares, todos capturados; ver «Evidencia final»).

### Excepciones globales (spec §5.4)

- Controles del sistema (calendario nativo, mapa, teclado, alertas, hojas, barra de estado).
- Cuántos elementos hay y cómo de largos son los textos: los bocetos traen datos de relleno.
- El dibujado propio de la web (la maqueta pinta un rectángulo en lugar del mapa).
- Barra inferior: ver «Decisiones del usuario».
- Calendario de rango: ver «Decisiones del usuario».

### Tanda 1

| Pantalla | Boceto | Estado | Excepciones |
| --- | --- | --- | --- |
| `(auth)/entrar` | 24 | Hecho | Apple sigue deshabilitado («Muy pronto»). Las pestañas Entrar/Crear cuenta sustituyen la fila «¿No tienes cuenta?»; «Crear cuenta» pasa de rol botón a rol pestaña (es un conmutador). |
| `(auth)/crear-cuenta` | 47 | Hecho | Círculo de volver añadido (equivale al gesto de sistema). |
| `(auth)/verificar` | 48 | Hecho, sin captura | Sin captura: necesita un registro previo en memoria. Código de 6 casillas (la app usa código, no enlace); sin «Abrir mi correo» (no existe). |
| `(auth)/recuperar` | 49 | Hecho | Textos de la app («Enviar código»). |
| `(auth)/nueva-clave` | 89 | Hecho, sin captura | Sin captura: necesita el correo de recuperación en memoria. |
| `(auth)/clave-cambiada` | 81 | Hecho | — |
| `primeros-pasos` | 25 | Hecho | Presupuesto sigue siendo campo numérico (el boceto es un deslizador). Sin «Usar mi ubicación» (no existe). «Ahora no» con 44 de alto. |
| Términos (`RootTermsGate`, Google) | 91 | Hecho | El 91 es el índice legal, no esta pantalla: se viste con el marco común. |
| `(tabs)/perfil` | 26 | Hecho | Sin panel del creador, planes comprados, vender planes, pestañas ni tarjetas de planes (otras fases). El engranaje es el botón «Ajustes» existente. |
| `ajustes/index` | 27 | Hecho | Sin «Cobros y datos fiscales» ni «Centro de ayuda» (otras fases). Secciones Privacidad y Legal de la app. Moneda sin símbolo. |
| `ajustes/privacidad` | 28 | Hecho | Sin «Mostrar mis viajes personales» ni la nota de reservas. «Eliminar mi cuenta» sin fondo blanco. |
| `ajustes/editar-perfil` | 108 | Hecho | Avatar sin «Cambiar foto» (fotos, otra fase). Usuario sin «@». |
| `ajustes/correo-clave` | 109 | Hecho | — |
| `ajustes/cuentas` | 110 | Hecho | Sin subtítulo de correo en Google; Apple «Muy pronto», sin botón «Conectar». |
| `ajustes/idioma`, `moneda` | 111, 112 | Hecho | — |
| `ajustes/notificaciones` | 113 | Hecho | Títulos de la app. |
| `ajustes/legal`, `legal/[doc]` | 123–126 | Hecho | 124 (términos de compra) y 126 (cookies) no existen en la app. El «Volver» inferior es ahora el círculo de la cabecera (misma acción). |
| `ajustes/descargar-datos` | 93, 83 | Hecho | 3 ítems de la app (el boceto trae 4). El estado `ready` (83) está vestido pero no se alcanza en la maqueta (necesita compartir un archivo): sin captura. |
| `ajustes/eliminar-cuenta` | 92 | Hecho | 3 ítems de la app. Botón «Cancelar» con la clave `deleteAccount.cancel` (hace `router.back`). |
| `ajustes/cuenta-eliminada` | 84 | Hecho | Sin círculo de volver (no hay adónde volver). |

### Tanda 2

| Pantalla | Boceto | Estado | Excepciones |
| --- | --- | --- | --- |
| Barra de pestañas `(tabs)/_layout` | 16, 26 | Hecho, con cambio del usuario | Cápsula flotante solo con iconos. Ver «Decisiones del usuario». |
| `(tabs)/mis-viajes` | 16, 40 | Hecho | 4ª pestaña «Archivados» (la app la tiene, el boceto 3). Etiqueta de estado con el texto de la app. Vacío: «Añadir un viaje» como botón principal rojo. Sin «Elegir plan», «Publicar como plan», «Continuar», «Planificar un viaje». |
| `(tabs)/descubrir`, `guardados` | 40, 54 | Hecho | Estado vacío «Muy pronto» con `StateView`. |
| `viajes/nuevo` | 17 | Hecho | Solo «Añadir mi propio viaje». |
| `viajes/crear`, `editar` | 17, Calendario | Hecho | Sin boceto propio. Un solo calendario de rango (ver «Decisiones del usuario»). |
| `viajes/[tripId]/ficha` | 44 | Hecho | Sin fila del plan, Viajeros ni «Salir del viaje». La portada no es pulsable. |
| `archivar`, `archivado` | 69, 76 | Hecho | Sin aviso de deudas ni «Publicar». `archivado` sin círculo de volver. |
| `eliminar`, `eliminado` | 71, 78 | Hecho | 1 ítem. Botón «Eliminar viaje». `eliminado` sin círculo de volver. |

### Tanda 3

| Pantalla | Boceto | Estado | Excepciones |
| --- | --- | --- | --- |
| `viajes/[tripId]/itinerario` | 52, 96 | Hecho, 96 no replicado | Sin papelera de parada, sin nota de traslados, sin barra «Guardar itinerario» (la app guarda al instante). El 96 no se replica: ninguna ruta renderiza esa lectura. |
| `viajes/[tripId]/index`, `dia/[dayNumber]` | 2, 142, 143 | Hecho | Sin foto por fila, sin «Plan de…», «Fotos» ni barra Plan/Hoy/Cartera/Gastos. Conserva Plan/Hoy, «Ficha del viaje» y «Editar itinerario». |
| `viajes/[tripId]/parada/[stopId]` | 1 | Hecho | Portada con degradado (no foto). Sin guardar parada, plan probado, consejo, reservar ni afiliación. |
| `viajes/[tripId]/sitio` | 20 | Hecho | Sin mapa de fondo ni hoja inferior; botón «Buscar» visible (búsqueda al enviar, política de Nominatim). |
| `viajes/[tripId]/sitio-mapa` | 106 | Hecho | Mapa en caja de 320 (no a pantalla completa); sin buscador ni nombre del sitio antes de confirmar. |
| `viajes/[tripId]/sitio-enlace` | 107 | Hecho | Sin miniatura de mapa. |
| `viajes/[tripId]/hoy` | 3, 90 | Hecho | Sin chip de lluvia, mapa de ruta, foto, «Entrada lista» ni «Plan B». El permiso denegado es una tarjeta sobre «Hoy», no pantalla completa. |
| `StateScreen`, `ApiStatusBanner` | 53, 98 | Hecho | Sin «Código E-…» ni «Hablar con soporte». `loading` con el texto visible «Cargando…». |

## Decisiones del usuario tras las pruebas en el iPhone

- Barra inferior de pestañas (`3ef0bba`..`338ee17`): cápsula flotante estilo Instagram, solo iconos, sin etiquetas visibles.
  - Motivo: icono + texto la hacían demasiado ancha y no aprovechaba todo el ancho.
  - Desviación del boceto, anotada aquí. Cada pestaña conserva rol `tab`, `accessibilityLabel`, estado `selected` y alto mínimo de 56.
  - Hueco inferior compartido: `tabBarClearance(bottomInset)`, `TabBarClearanceProvider` y `useTabBarClearance()` en `@app/ui`, provisto por `(tabs)/_layout` y usado por Mis viajes (lista, vacío, sin sesión), Descubrir, Guardados y Perfil. Es una constante (56 + márgenes + inset), no se mide.
- Calendario de rango (`31cbb08`..`b2abcd4`): Nuevo y Editar viaje usan un solo calendario para elegir ida y vuelta, según el boceto `Calendario.dc.html`, en lugar de dos campos de fecha.
  - Componente propio `DateRangeField` en RN puro (sin dependencias nuevas), igual en nativo y web. Mismos datos y validaciones que antes.
  - Se eliminaron `DateField(.web)` y la dependencia `@react-native-community/datetimepicker`.
  - Columnas de 44 px desde 360 de ancho, sin `hitSlop` (solapaba casillas vecinas). Por debajo de 360 la casilla baja de 44 (a 320, unos 40): excepción aceptada y documentada en el estilo `cell`.
  - Un viaje de un solo día muestra «Viaje de un día» en lugar de «0 noches».
  - Cambio de comportamiento: «Fin anterior al inicio» ya no se puede producir con la interfaz (un toque anterior a la ida reinicia la selección). El mensaje `endBeforeStart` sigue en el esquema (`tripFormSchema.ts`, con test) como defensa. Para cambiar solo la vuelta en Editar hay que tocar de nuevo ida y vuelta.

## Fallo reportado por el usuario: «atrás» desde un viaje llevaba a Perfil

- [x] Corregido (`6ab5380`, `fb4e884`).
  - Causa raíz: el layout raíz usaba `<Slot />` (desde la fase 0), así que `(tabs)`, `viajes/`, `ajustes/`, `(auth)/` y `legal/` eran hermanos y abrir `/viajes/x` sustituía las pestañas. `router.back()` caía en el historial interno de las pestañas.
  - Arreglo:
    - `src/navigation/RootNavigator.tsx`: un `Stack` raíz (con las puertas y proveedores intactos).
    - Salidas de flujo y retorno tras el login con `dismissTo`, en lugar de `replace` (que dejaba pantallas duplicadas): archivado, eliminado, 404, cuenta eliminada, clave cambiada, recuperar, registro, verificar, entrar y primeros pasos. `AuthLayout` ya no usa `<Redirect>`: llama a `dismissTo("/descubrir")` en un efecto.
    - `useGoBack(fallback)`: `canGoBack() ? back() : replace(fallback)`. Lo usan los círculos de volver y los botones guardar/cancelar (antes `router.back()` desnudo, sin efecto en un enlace profundo).
  - Resumen de la auditoría (tabla completa en el informe de la tarea): se revisaron unas 45 transiciones; la mayoría ya estaban bien (OK). Las corregidas fueron:
    - abrir un viaje desde Mis viajes (volvía a Perfil);
    - guardar un viaje nuevo (volvía a Perfil o Descubrir);
    - archivado (a Mis viajes y «Deshacer», que duplicaba la ficha);
    - eliminado y 404;
    - cuenta eliminada;
    - clave cambiada (dejaba «Recuperar» debajo);
    - «ya tengo cuenta» y «cambiar correo»;
    - el login y «Explorar» (dejaban dos `(tabs)` en la pila);
    - los volver de Ajustes sin historial.
  - Tests: `src/navigation/navigation.test.tsx` (11) y `auth.test.tsx` (6) con `renderRouter` y los layouts reales, con aserciones de ruta tras cada paso y de la pila raíz tras el login.
  - Comportamiento que se mantiene: tras volver a Mis viajes, un «atrás» más lleva a Descubrir (`backBehavior` por defecto de las pestañas, estándar).
  - No verificado en el dispositivo hasta la prueba pendiente de arriba; solo con `renderRouter`.

## Textos cambiados

- Ninguno cambió de significado ni obligó a tocar un test de comportamiento. Lo que cambió:
  - Los «Volver» y «Cancelar» de texto al pie pasan a círculo de volver en la fila superior (mismo rol, misma etiqueta y misma acción).
  - Nuevo viaje: la pregunta pasa a ser el título (28) y «Nuevo viaje» la etiqueta de la fila superior (textos que ya existían).
  - Editar perfil: el título pasa a «Tu perfil»; «Editar perfil» queda en la fila superior.
  - Perfil propio: se quita «Sobre ti» (el boceto solo muestra la bio).
  - Cambios de rol (el test se actualizó, no se quitó): pestañas de la barra inferior de `button` a `tab`; «Crear cuenta» en el acceso de `button` a `tab`; «Ahora no» y «Abrir Ajustes» del permiso de ubicación de enlace de texto a botón secundario (mismo rol botón).
  - «Fin anterior al inicio» ya no aparece por la interfaz (calendario de rango).
- Textos nuevos (en `es.json`; `en.json` solo tiene `tabs` y `settings` por diseño y cae a es): `auth.labels.*`, `auth.placeholders.*`, `onboarding.chosen_*`, `settings.done`, `editProfile.heading`, `downloadData.label`, `deleteAccount.label`, `notificationsScreen.*Hint`, `tabs.soonTitle`, `tabs.discoverSoon`, `tabs.savedSoon` (también en `en.json`), `viajes.stop.howToGet`, `viajes.range.*`.
- Textos quitados por no tener uso: `viajes.itinerary.back`, `viajes.timeline.back`, `viajes.addPlace.subtitle`, `addPlace.back`, `mapPick.back`, `pasteLink.back`, `today.back`, `profile.about`.

## Estados de boceto no creados (spec §8.2)

Se anotan para fases futuras; no se pintan por ser de otras fases o por no existir el estado en la app.

- Acceso: estado 88 «Revisa tu correo» (la app pasa directo a nueva clave); «Abrir mi correo»; deslizador de presupuesto; «Usar mi ubicación» en primeros pasos.
- Perfil y ajustes: panel del creador, planes comprados, vender planes, pestañas Planes/Viajes/Guardados; «Cobros y datos fiscales», «Centro de ayuda»; «Mostrar mis viajes personales», nota de reservas y cifrado; «Cambiar foto»; «Conectar» Apple/Google; valor «Activadas»; ítems de fotos, planes y cobros en descargar y eliminar cuenta.
- Mis viajes y viaje: «Borrador», «Elegir plan», «Publicar como plan», «Continuar», «Planificar»; viajeros e invitar, «Salir del viaje»; aviso de deudas, publicar tras archivar, planes comprados; subtítulo de tarjeta («Plan de…», «38 fotos»).
- Itinerario, Timeline y parada: papelera de parada, «+» de día, barra «Guardar itinerario»; foto de parada y de cada fila; guardar parada, galería, plan probado, consejo del creador, reservar y afiliación, «Añadir a mi día»; «Fotos»; barra Plan/Hoy/Cartera/Gastos; boceto 96 como pantalla propia.
- Añadir sitio y Hoy: mapa de fondo y hoja inferior de «Añadir sitio»; selector de día y hora en la hoja; buscador sobre el mapa; nombre y dirección del sitio antes de confirmar; miniatura de mapa en «Pegar enlace»; chip de lluvia, mapa de ruta, indicación de camino, foto, «Entrada lista» y «Plan B»; pantalla completa de permiso de ubicación.
- Estados del sistema: «Código E-…» y «Hablar con soporte».

## Piezas de `@app/ui` y tokens

- Piezas nuevas con test de rol y etiqueta: `Button` (primary, secondary, danger, text, dark, light, onDark; compact; icon; loading), `Card`, `ScreenHeader`, `LargeTitle`, `TextField`, `ListRow`/`ListSection`, `StateView`, `IconBadge`, `Banner`, `SegmentedTabs` (`pills` y `days`), `StatusBadge`, `TripCard`, `TabBar` (cápsula), `Icon` (33 iconos de línea, decorativo).
- Tokens (`tokens.ts`): colores, familias de fuente por peso, `typography`, sombras, radios, `controlHeight`, `spacing`, `iconSize`, degradados de portada.
- Tests de reglas (`styleRules.test.ts`): ningún estilo combina `fontWeight` con una familia propia; ninguna pieza con texto usa `height` en lugar de `minHeight`.
- Todo el código de la maqueta vive en `apps/mobile/src/maqueta/` y solo se carga con `EXPO_PUBLIC_MAQUETA === "1"`.

## Resultado de los puntos de la tarea 1 y reglas fijadas

- Instantáneas duplicadas de `react-dom` y `worklets` en el lockfile: resueltas con los `overrides` de pnpm.
- `react-native-web` está fijado; también, con versión exacta (sin `~`), `@expo/metro-runtime` (58.0.19) y `expo-linear-gradient` (58.0.4), en `apps/mobile` y `packages/ui`.
- Tarea 5: el tipo `BottomTabBarProps` se resolvió con la forma de `navigateToTab`.
- Toda pieza de `@app/ui` exporta su `styles`.
- `TabBar` recibe sus propias props estructurales más `bottomInset`; `@app/ui` no importa navegación ni `safe-area`.
- La tarea 3 sustituyó todo `fontWeight` por familias de fuente.
- La ruta `maqueta-piezas` usaba un `Redirect` y un `require` condicional; se borró en la tarea 10.
- Los flujos de Maestro (`viajes.yaml`, `cuenta.yaml`) se actualizaron al calendario de rango y a los `testID` (`login-submit`, `archive-submit`, `tab-*`); siguen sin correr en el CI.

## Aplazados (menores para fases posteriores)

No bloquean esta fase; salieron en las revisiones y se dejaron fuera a propósito.

### Infraestructura y maqueta

- `jest.config.js`: bloque `transformIgnorePatterns` sin uso y comentario engañoso.
- `server.test.ts` importa `packages/contracts/openapi.json` por ruta relativa: añadir el export `./openapi.json`.
- `session.ts`: alias `const KEY = SESSION_KEY`.
- Maqueta: `POST /v1/viajes` fija `Asia/Tokyo`; `seedMaqueta` no sale pronto en nativo.
- `comparar.mjs`: `fail()` deja el perfil temporal de Chrome.
- `check-maqueta`: la exclusión `SHARED_LITERALS` es global y `jsxText` es una heurística con regex.
- `MapPickScreen` en la maqueta usa `requestDeviceLocation.web` (Kioto fija).
- Los estados que no se alcanzan por URL se capturan en la ruta base, salvo los que tienen conmutador de maqueta (`?error=`, `?ubicacion=`).

### Tokens y piezas de `@app/ui`

- `heading` 24/26: interlineado ajustado, a vigilar.
- Comentario del `layout` de `tokens.ts` mal ajustado.
- `ListRow`: descarta `accessibilityHint` en filas no pulsables; no tiene fila de dos líneas (etiqueta + subtítulo) como la de Ficha.
- `styleRules`: la exención `divider` va por nombre y es global.
- `StatusBadge`: el test cubre un solo tono (hacerlo por tabla con todos los tonos).
- Tarea 4: sin tests de `ListRow` con `tone="danger"` ni de `TextField` enfocado.
- `TabBar` no reenvía `tabLongPress` ni `tabBarButton`.
- `tabBarClearance` es constante, no medida; las ramas de carga y error no llevan el hueco (son cortas y sin scroll).

### Duplicación y estructura (aplazado ahora)

- Ayudantes duplicados:
  - cuentas de `hitSlop` hasta 44 por triplicado (`Button` `compactHitSlop`, `ScreenHeader` `actionHitSlop`, `AuthScreen` `actionHitSlop`);
  - el botón circular blanco con icono por cuadruplicado (`ScreenHeader.back`, `MyProfileScreen.gear`, `StopCardScreen.back`, `DateRangeField.monthButton`);
  - `MyProfileScreen` reimplementa las ramas de carga y error de `WithProfile`.
  - Propuesta: `CircleIconButton` y `hitSlopTo44` en `@app/ui`.
- Piezas de pantalla compartidas que viven en `features/identidad` (marco `AuthScreen`, `useGoBack`, `TextField`, `TextAction`): mover `useGoBack` a `src/navigation` y convertir `AuthScreen` en un `ScreenFrame` compartido.
- El acceso tiene dos controles llamados «Entrar»: la pestaña y el botón de enviar (los flujos de Maestro usan los `testID` `login-submit` y `tab-*`).
- Heredado, que la revisión final no quiso juzgar:
  - `GoogleTermsScreen` empuja `/legal/*` mientras la puerta sustituye el navegador;
  - el botón físico de atrás de Android desde una pantalla abierta por enlace profundo sale de la app (no hay ruta inicial);
  - si la sesión caduca a mitad de un viaje, se pierde el sitio del usuario;
  - tras iniciar sesión se llega a Descubrir, no a la pestaña de origen.

### Acceso y perfil

- `auth.login.noAccount` y `legal.back` en `es.json` sin uso.
- Sin tests que pulsen los círculos de volver, la pestaña «Crear cuenta» ni `InterestTile`.
- `TextAction`: su `hitSlop` puede solapar vecinos (no verificado en todos los usos).
- Sin test de cabecera única en una pantalla con etiqueta + título de la tarea 6.
- El botón de la esquina de perfil duplica el estilo del círculo de `ScreenHeader`.
- Sin tests de «Cancelar» y del botón de borrar deshabilitado en una pantalla concreta de perfil (cubiertos solo en eliminar cuenta).
- `PasteLinkScreen`: agrupación de imports.
- `DateField`: ya no existe (sustituido por el calendario).

### Viajes

- `tripBadge` calcula la fase también para viajes archivados.
- `ItineraryParts`: radio calculado `radius.chip + xxs`; `PlanTodayTabs` con estilos de pestaña propios; asa de 36 y constantes `TRAVEL_*` locales en `ItineraryEditScreen`.
- `PIN_STEM` 34 como literal en el mapa.
- `ApiStatusBanner` sin test.
- Calendario: `calendar.ts` tiene nombres de mes y día en español fijos (igual que `tripDates.ts`); moverlos con la internacionalización a inglés. Columna exactamente de 44 a 360 (sin margen); el test lee el token `spacing`, no el relleno interior de `AuthScreen` (riesgo de deriva).

### Navegación

- Cold-start en `/entrar` con sesión iniciada: sin test.
- Efecto en la pila de la ruta en sitio de `OnboardingGate`: sin comprobar.
- `backBehavior` de las pestañas sin cambiar (`firstRoute`): aceptado.
- Las puertas (Onboarding, Términos) se pintan en lugar de `children`: al activarse desmontan el `Stack` y al cerrarse lo reconstruyen con la URL actual (comportamiento previo, sin bucles en los tests).

## Evidencia final de la comparación

- [x] `pnpm --filter @app/mobile comparar` con todas las pantallas (2026-12-22, maqueta en el puerto 8081, parada después): 54 pares, cada uno con «boceto ok, app ok». Salida en `apps/mobile/.comparar/index.html`, local y sin subir.
  - Limitaciones: `verificar`, `nueva-clave` y el estado `ready` de descargar datos no se alcanzan por URL; `recuperar-enviada` y `datos-preparando` no existen como estado.

## Tests

- [x] `pnpm test` en verde (2026-12-22).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` (510 módulos) y `pnpm format:check` en verde.
- [x] `pnpm build` en verde (Worker en seco y bundle de Android).

### Recuento de `pnpm test` (raíz, 2026-12-22, en verde)

| Paquete | Tests | Fase 2 |
| --- | --- | --- |
| `@app/api` | 479 | 479 |
| `@app/mobile` | 363 (57 suites) | 276 |
| `@app/contracts` | 52 | 52 |
| `@app/shared` | 32 | 32 |
| `@app/boundaries` | 17 | 17 |
| `@app/ui` | 84 (15 suites) | 6 |

Ningún test de comportamiento se borró ni se debilitó: los que cambiaron de consulta (rol de pestañas, «Crear cuenta», `replace` a `dismissTo` en los mocks de router) se actualizaron en el mismo commit.

## Centinela de la maqueta

- [x] `pnpm --filter @app/mobile check:maqueta` tras `pnpm build`: «bien, ni `MAQUETA_CENTINELA_7f3a` ni 85 literales de la maqueta aparecen en 33 archivos» del bundle de Android.
  - Hermes guarda las cadenas con acentos o ñ en UTF-16LE: el script busca cada literal en ASCII y en UTF-16LE (comprobado con una sonda no commiteada que simula un literal con tildes en el bundle: sale con 1).
  - Además de la cadena centinela, el script busca cualquier literal distintivo (16 o más caracteres) de `src/maqueta/**`.
  - Comprobado en negativo en las tareas 2 y 4: con `EXPO_PUBLIC_MAQUETA=1` exportado, o con la ruta `maqueta-piezas` sin proteger, el script falla con salida 1.
  - La ruta `maqueta-piezas` y `Piezas.tsx` se borraron al final (tarea 10).
- [x] Corre en el job `ci` como un paso más tras `pnpm build`.

## CI

- [x] Job `ci` con el paso `check:maqueta`. Su resultado en la PR lo rellena el controlador al abrirla.
  - [ ] `ci` en verde en la PR de la fase 2b: pendiente de la PR.

## Despliegue

- Esta fase solo cambia la app (`apps/mobile`, `packages/ui`, docs y CI). No cambia la API, el contrato ni la base de datos, así que no hace falta desplegar la API ni migrar.
- Tras el merge a `main` se etiqueta `v0.3.1` (con el sí del usuario). La etiqueta marca el hito; el despliegue a producción solo repite el actual.
- Las pruebas en el iPhone siguen siendo con Expo Go contra staging.
