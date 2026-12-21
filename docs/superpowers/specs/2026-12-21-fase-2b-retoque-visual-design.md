# Fase 2b · Retoque visual: diseño

- Fecha: 2026-12-21
- Deriva de: `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§9, fila 2b).
- Bocetos: `disenos/*.dc.html` (sin seguimiento en git), índice `disenos/canvas.json`. La fuente de verdad es el artifact «Bocetos app de planes de viaje».

## 1. Qué es y por qué

Las fases 0–2 dejaron la app funcionando pero solo funcional: cada pantalla lleva sus propios estilos y apenas se parece a su boceto. Esta fase hace que todas las pantallas existentes se vean **igual que su boceto** sin cambiar lo que hacen. Así no hay que rehacerlas más adelante, y desde la fase 3 cada pantalla nueva se hace fiel al boceto desde el principio, con las piezas que salen de aquí.

Los bocetos son orientativos solo en dos sentidos, decididos por el usuario:
- sus datos son de relleno (nombres, importes, fechas, recuentos);
- no se meten piezas de otras fases que aparezcan en ellos.

## 2. Objetivos, no objetivos y antiobjetivos

**Objetivos**
- Cada pantalla de la tabla del §6 se ve igual que su boceto en distribución, medidas, colores, tipografía, radios, sombras, degradados e iconos. **[decidido por el usuario: opción «igual que el boceto»]**
- Un conjunto de piezas compartidas en `@app/ui` que todas las pantallas usan, para que lo mismo se vea igual en todas partes.
- Un modo para ver la app en Chrome con datos de ejemplo, y comparar cada pantalla con su boceto en una captura lado a lado. **[decidido por el usuario: comprobación en web, en Chrome]**

**No objetivos**
- Funcionalidad nueva, rutas nuevas o cambios de comportamiento, de API o de base de datos.
- Pantallas de fases futuras. `Descubrir` y `Guardados` siguen siendo pestañas vacías, aunque con el aspecto de un estado vacío de los bocetos.
- Modo oscuro (los bocetos solo tienen modo claro).
- La «web mínima» de la fase 3. El modo web de esta fase es solo una herramienta de desarrollo y no se publica.

**Antiobjetivos** (aunque funcione técnicamente, sería un fracaso)
- Que una pantalla pierda o cambie un comportamiento, un texto de error, un estado de carga o de error, o la accesibilidad que ya tenía.
- Meter en una pantalla piezas de otras fases porque salen en el boceto: «Elegir plan», «Publicar como plan», recuentos de fotos, Cartera, gastos, grupo, valoraciones…
- Que los datos de ejemplo del modo web acaben en una compilación de la app o en producción.
- Que cada pantalla reinvente una pieza que ya existe en `@app/ui`.

## 3. Restricciones

- Coste cero. Las dependencias nuevas son de Expo o de su ecosistema, gratuitas y compatibles con Expo Go: `react-native-svg`, `expo-linear-gradient`, `react-native-web`, `react-dom` y `@expo/metro-runtime`. Se instalan con `npx expo install`, para que salgan las versiones del SDK.
- Se mantienen las reglas del monorepo:
  - fronteras entre módulos (`pnpm boundaries`);
  - TypeScript estricto;
  - todos los tests actuales en verde;
  - `@app/ui` no depende de la app ni de ningún módulo.
- Las evidencias gráficas no se suben al repositorio (decisión del usuario en las fases 1 y 2). Las capturas lado a lado se quedan fuera del repo.
- Botones y zonas táctiles de al menos 44 px (`controlHeight.min`).

## 4. Enfoques

**Cómo construirlo**
- **Elegido (decisión de Claude):** primero las piezas compartidas, luego las pantallas en tres tandas.
- **Descartado:** pantalla a pantalla, sacando las piezas sobre la marcha. Acaba en variantes de la misma pieza, y la fidelidad exacta pide una pieza única por concepto.
- **Descartado:** retocar solo los estilos de cada pantalla, sin piezas. Es justo lo que hay hoy.

**Cómo comprobar la fidelidad** (lo eligió el usuario)
1. Emulador de Android en el PC: muestra lo que se ve en un móvil y yo podría sacar capturas solo, pero son varios GB de instalación. Descartado por el usuario.
2. **App en web, en Chrome. Elegida.** Es rápido y no instala nada pesado. Cuesta que la web no es exactamente el móvil: el dibujado de las letras, las sombras y los controles nativos cambian algo, y los mapas no se ven en web. Por eso la prueba en el iPhone al final de cada tanda sigue siendo obligatoria.
3. Solo capturas del iPhone: cada comparación dependería del usuario. Descartado.

**Con qué datos se ve la app en web**
- **Elegido (decisión de Claude):** el modo maqueta, con un servidor falso y datos de ejemplo dentro de la app.
- **Descartado:** contra staging. Obligaría a abrir CORS en la API para `localhost` y a que el usuario inicie sesión en cada comprobación (Claude no escribe contraseñas reales). Además, los datos no serían estables entre capturas.

## 5. Cómo se hace

### 5.1 Modo maqueta en web (solo desarrollo)

- Se activa con `EXPO_PUBLIC_MAQUETA=1` y se lanza con `pnpm --filter @app/mobile maqueta` (`expo start --web` con esa variable). Sin la variable, la app se comporta exactamente como hoy.
- Cuando está activo:
  - **Servidor falso.** `getApiClient()` devuelve un cliente tipado real (`createApiClient`) cuyo `fetch` responde desde un servidor falso en memoria. Ese servidor tiene datos de ejemplo y estado: crear, editar o borrar en la maqueta se refleja hasta recargar la página.
  - **Sesión falsa.** Hay una sesión de ejemplo ya iniciada y un perfil con el onboarding hecho.
  - **Pantallas sin sesión.** Para ver entrar, crear cuenta, verificar y recuperar se puede arrancar la maqueta sin sesión, con un parámetro en la URL (`?sesion=no`).
- **Para que la maqueta nunca llegue a una compilación**, se cumplen las tres cosas:
  - el código de la maqueta vive en su propia carpeta, `apps/mobile/src/maqueta/`;
  - solo se carga con un `require` condicionado a `process.env.EXPO_PUBLIC_MAQUETA === "1"`, que Metro sustituye en la compilación y elimina como código muerto;
  - un test comprueba que el bundle de producción (`expo export`) no contiene una cadena centinela de la maqueta.
- **Los datos de ejemplo imitan los bocetos** para que la comparación sea justa: un viaje a Kioto en curso con paradas el día de hoy, uno a Lisboa próximo, uno a Oporto pasado y uno archivado, y un perfil con nombre. No son copia literal del boceto: solo tienen que llenar la pantalla igual.
- **Sustitutos solo para web**, con archivos `.web.tsx` / `.web.ts` que Metro elige al compilar para web (las versiones nativas no cambian):
  - `react-native-maps`: un rectángulo con el aspecto del mapa del boceto y el pin en el centro;
  - `@react-native-community/datetimepicker`: un campo de fecha u hora HTML;
  - `expo-secure-store`: un almacén en memoria;
  - `expo-location` y `expo-clipboard`: se comportan como «permiso concedido» con una posición fija y «portapapeles vacío».
- **Para comparar**, Claude abre en Chrome el boceto (`disenos/<Nombre>.dc.html`) y la pantalla de la maqueta en una ventana de 390×844, captura las dos y las pone lado a lado. Corrige hasta que coinciden, salvo las excepciones del §5.4.
- Las capturas se guardan fuera del repo y se enseñan al usuario en cada tanda, por ejemplo en un artifact privado.

### 5.2 Piezas compartidas en `@app/ui`

Primero se sacan de los bocetos los valores que se repiten y se añaden a `tokens.ts`:
- tamaños de letra y alturas de línea por nivel;
- sombras;
- colores que faltan (peligro, aviso, blanco, superposiciones);
- la paleta de degradados de las portadas.

Las piezas se sacan de los bocetos. Cada una tiene su test de render y de accesibilidad:

| Pieza | Qué es | Dónde sale en los bocetos |
| --- | --- | --- |
| `Icon` | Iconos de trazo de 24×24 copiados de los SVG de los bocetos (`react-native-svg`). Solo los que usan las pantallas de esta fase. Se eligen por nombre (`name`), con tamaño, color y grosor. | Todos |
| `ScreenHeader` | Atrás, título y acción opcional | Ajustes, Ficha del viaje, Nuevo viaje… |
| `LargeTitle` | Título grande de pestaña con acción («Mis viajes» + «Nuevo viaje») | Mis viajes, Mi perfil |
| `Button` | Ampliar el actual con variantes primaria, secundaria, peligro y texto, y con icono | Todos |
| `SegmentedTabs` / `FilterChips` | «Todos / Próximos / Pasados» y pestañas de días | Mis viajes, Timeline |
| `StatusBadge` | «En curso», «Pasado», «Archivado»… | Mis viajes, Ficha |
| `TripCard` | Portada con degradado, nombre, fechas y estado | Mis viajes |
| `ListRow` / `ListSection` | Fila con icono, texto, valor y flecha, agrupada en tarjeta | Ajustes, Privacidad, Idioma, Moneda… |
| `TextField` | Etiqueta, campo, ayuda y error | Entrar, Crear cuenta, Nuevo viaje… |
| `StateView` | Pantalla de estado: icono, título, texto y acciones (éxito, vacío, error, permiso) | Éxitos, Error genérico, Mis viajes vacío, Permiso denegado |
| `TabBar` | Barra inferior con iconos y etiquetas, para la pestañas de Expo Router (`tabBar`) | Mis viajes, Perfil |
| `Banner` | Aviso en línea (por ejemplo «La búsqueda no está disponible ahora») | Estados del sistema |

- La portada de cada viaje usa un degradado de la paleta de los bocetos, elegido de forma estable a partir del id del viaje. Así cada viaje mantiene su color.
- Las piezas propias de viajes que no se reutilizan fuera (la tarjeta de parada, la fila del Timeline, el bloque de traslado) se quedan en `apps/mobile/src/features/viajes/`, construidas con las piezas de `@app/ui`.

### 5.3 Tandas de pantallas

Cada tanda:
1. Rehace sus pantallas con las piezas compartidas.
2. Compara cada pantalla con su boceto en la maqueta.
3. Pasa todos los tests.
4. Termina con la prueba del usuario en el iPhone (Expo Go contra staging), que da el visto bueno a la tanda.

1. **Cuenta y ajustes:** entrar, crear cuenta, verificar, recuperar, nueva contraseña, contraseña cambiada, primeros pasos, términos, Mi perfil, Ajustes y sus subpantallas, documentos legales, descargar datos, eliminar cuenta y cuenta eliminada.
2. **Mis viajes:** la barra inferior, Mis viajes (con viajes y la primera vez), Descubrir y Guardados como estado vacío, nuevo viaje, ficha, editar, archivar, eliminar, archivado y eliminado.
3. **Itinerario:** itinerario, Timeline del día, tarjeta de parada, añadir sitio (buscar, elegir en el mapa, pegar enlace o dirección), Hoy y permiso de ubicación denegado.

### 5.4 Qué significa «igual que el boceto»

Iguales al boceto:
- distribución y orden;
- márgenes y espacios;
- tamaños y pesos de letra;
- colores, radios, sombras y degradados;
- iconos;
- alturas de botones y filas.

Excepciones, que se apuntan en la checklist:
- **Controles del sistema:** calendario, selector de hora, mapa, teclado, alertas y hojas del sistema, y la barra de estado. Se quedan nativos.
- **Piezas de otras fases:** no se pintan. Su hueco se cierra sin dejar un espacio raro.
- **Datos:** cuántos elementos hay y cómo de largos son los textos dependen de los datos reales.
- **Diferencias propias de la web:** el dibujado de las letras y de las sombras en Chrome. La referencia final es el iPhone.
- **Textos (decisión de Claude):**
  - se mantienen los de la app, que ya se revisaron en sus fases y de los que dependen los tests;
  - se añaden los títulos y etiquetas del boceto que faltan en la app;
  - si un texto del boceto dice lo mismo mejor, se cambia, y se anota en el resumen de la tanda para que el usuario lo vea;
  - los textos nuevos se añaden en `es.json` y en `en.json`.

## 6. Pantallas y bocetos

| Pantalla de la app | Boceto |
| --- | --- |
| `(auth)/entrar` | 24 · Entrar o crear cuenta (`Login`) |
| `(auth)/crear-cuenta` | 47 · Crear cuenta (`Registro`) |
| `(auth)/verificar` | 48 · Verificar correo (`VerificarCorreo`) |
| `(auth)/recuperar` | 49 · Recuperar contraseña (`RecuperarClave`); 88 · Revisa tu correo (`ClaveEnviada`) |
| `(auth)/nueva-clave` | 89 · Poner la nueva (`NuevaClave`) |
| `(auth)/clave-cambiada` | 81 · Contraseña cambiada (`ExitoClave`) |
| `primeros-pasos` | 25 · Primeros pasos (`Onboarding`) |
| Términos al registrarse (`RootTermsGate`, Google) | 91 · Términos y privacidad (`Terminos`) |
| `(tabs)/perfil` | 26 · Mi perfil (`Perfil`) |
| `ajustes/index` | 27 · Ajustes (`Ajustes`) |
| `ajustes/privacidad` | 28 · Privacidad y datos (`Privacidad`) |
| `ajustes/editar-perfil` | 108 · Editar perfil (`EditarPerfil`) |
| `ajustes/correo-clave` | 109 · Correo y contraseña (`CorreoClave`) |
| `ajustes/cuentas` | 110 · Cuentas conectadas (`CuentasConectadas`) |
| `ajustes/idioma` | 111 · Idioma (`Idioma`) |
| `ajustes/moneda` | 112 · Moneda (`Moneda`) |
| `ajustes/notificaciones` | 113 · Notificaciones (`AjustesNotif`) |
| `ajustes/legal`, `legal/[doc]` | 123–126 · Términos de uso, de compra, Política de privacidad, Cookies |
| `ajustes/descargar-datos` | 93 · Descargar mis datos (`DescargarDatos`); 83 · Preparando tus datos (`ExitoDatos`) |
| `ajustes/eliminar-cuenta` | 92 · Eliminar mi cuenta (`BorrarCuenta`) |
| `ajustes/cuenta-eliminada` | 84 · Cuenta eliminada (`CuentaBorrada`) |
| Barra de pestañas `(tabs)/_layout` | La barra inferior de 16 · Mis viajes y 26 · Mi perfil |
| `(tabs)/mis-viajes` | 16 · Mis viajes (`MisViajes`); 40 · Primera vez (`MisViajesVacio`) |
| `(tabs)/descubrir`, `(tabs)/guardados` | Estado vacío con el estilo de 40 y 54 (sin el contenido de 5 y 35, que es de otras fases) |
| `viajes/nuevo`, `viajes/crear` | 17 · Nuevo viaje (`NuevoViaje`) |
| `viajes/[tripId]/ficha`, `editar` | 44 · Ficha del viaje (`FichaViaje`) |
| `viajes/[tripId]/archivar`, `archivado` | 69 · Archivar viaje; 76 · Viaje archivado |
| `viajes/[tripId]/eliminar`, `viajes/eliminado` | 71 · Eliminar viaje; 78 · Viaje eliminado |
| `viajes/[tripId]/itinerario` | 52 · Editar mi itinerario; 96 · Itinerario propio de Lisboa |
| `viajes/[tripId]/index`, `dia/[dayNumber]` | 2 · Timeline del día; 142–143 · Días 2 y 3 |
| `viajes/[tripId]/parada/[stopId]` | 1 · Tarjeta de parada (`Main`) |
| `viajes/[tripId]/sitio` | 20 · Añadir sitio (`AnadirSitio`) |
| `viajes/[tripId]/sitio-mapa` | 106 · Elegir en el mapa (`MapaElegir`) |
| `viajes/[tripId]/sitio-enlace` | 107 · Pegar dirección o enlace (`PegarDireccion`) |
| `viajes/[tripId]/hoy` | 3 · Modo Hoy (`Hoy`); 90 · Permiso denegado (`PermisoDenegado`) |
| Estados de error y carga (`StateScreen`, `ApiStatusBanner`) | 53 · Error genérico; 98 · Índice de estados |

Si una pantalla de la app no tiene boceto propio, se hace con las piezas compartidas y el estilo de su boceto más cercano, y se anota en la checklist.

## 7. Cómo se sabe que está hecho

- Cada pantalla del §6 tiene su comparación lado a lado revisada. Las diferencias que quedan son solo las excepciones del §5.4, anotadas.
- El usuario da el visto bueno de cada tanda en el iPhone.
- `pnpm test`, `typecheck`, `lint`, `boundaries` y el CI en verde. No se borra ni se debilita ningún test de comportamiento: si cambia una consulta por texto o por rol, se actualiza el test, nunca se quita.
- Las piezas nuevas de `@app/ui` tienen tests.
- El test del centinela de la maqueta pasa: el bundle de producción no contiene la maqueta.
- La checklist `docs/fases/fase-2b-checklist.md` está completa y el usuario la aprueba al mergear la PR de cierre.
- **Etiqueta (decisión de Claude): `v0.3.1`.** La API no cambia, así que el despliegue a producción solo repite el actual. La etiqueta marca el hito.

## 8. Decisiones tras la revisión del diseño (decisiones de Claude)

1. **Qué gana si el boceto muestra otra interacción.** Gana el comportamiento actual: qué hace cada toque, adónde lleva y en qué orden van los pasos. Del boceto se copia lo visual, incluido el tipo de control cuando hace lo mismo; por ejemplo, un interruptor en vez de una casilla para la misma opción. Si copiar el boceto obligara a cambiar lo que pasa, se queda como está y se anota en la checklist.
2. **Pantallas con dos bocetos.** Solo se viste un estado que la pantalla ya tiene; por ejemplo, el estado `ready` de descargar datos con el boceto 83. Si el segundo boceto muestra un estado que la app no tiene, no se crea: se anota en la checklist como pendiente para una fase futura.
3. **Tipografía.** Hoy la app carga solo Inter 400 y Space Grotesk 700, y los bocetos usan pesos 500, 600 y 700. Se cargan los pesos que usan los bocetos con `@expo-google-fonts` (ya instalado), y los tokens de tipografía nombran cada familia con su peso.
4. **Primera tarea: arrancar la app en web.** Antes de las piezas, una tarea deja la maqueta funcionando en Chrome con las dependencias del SDK y añade los sustitutos `.web` que hagan falta además de los del §5.1. Puede hacer falta para `react-native-reanimated`, `react-native-gesture-handler`, la lista arrastrable y otras librerías nativas. Si una librería no tiene arreglo razonable en web, esa pantalla se compara solo en el iPhone y se anota.
5. **Test del centinela.** Es un script aparte (`pnpm --filter @app/mobile check:maqueta`). Exporta el bundle de producción para Android (`expo export --platform android`, la plataforma que se compila con EAS) sin `EXPO_PUBLIC_MAQUETA` y busca la cadena centinela. Corre en el job `ci` como un paso más, pero no dentro de `pnpm test`.
6. **Sesión falsa.** La maqueta se engancha en los puntos de entrada que ya existen: el cliente de la API (`getApiClient`), el almacén de la sesión (`session.ts`, a través del sustituto web de `expo-secure-store` con una sesión precargada) y el reporte de Sentry, que se desactiva en la maqueta. `src/maqueta/` solo importa la parte pública de cada feature y de `lib`. No se relajan las fronteras: si hace falta, se exporta algo más por la puerta pública.
7. **Textos y tests.** Se aplica la regla del §5.4. Un texto solo se cambia si el boceto dice lo mismo de forma más clara. Cada cambio se lista en el resumen de su tanda, y su test se actualiza en el mismo commit.

## 9. Lo que se deja a quien construya

- Los nombres exactos de las props de cada pieza, y si `SegmentedTabs` y `FilterChips` son una pieza o dos.
- Cómo se organiza el servidor falso por dentro (puede reutilizar las ideas de `installFakeApi` en `apps/mobile/src/lib/testing.ts`).
- Qué iconos concretos hacen falta, sacados de los SVG de los bocetos de cada tanda.
- El orden de las pantallas dentro de cada tanda.
