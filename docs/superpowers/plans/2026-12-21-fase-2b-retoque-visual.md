# Fase 2b · Retoque visual: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que todas las pantallas existentes de la app se vean igual que sus bocetos, sin cambiar lo que hacen, con piezas compartidas en `@app/ui` y un modo maqueta en web para comparar.

**Arquitectura:**
1. Primero la infraestructura: la app arranca en web, un modo maqueta (servidor falso y datos de ejemplo, solo en desarrollo) y un comparador de capturas lado a lado.
2. Después los tokens, los iconos y las piezas de `@app/ui`.
3. Por último las pantallas, en tres tandas. Cada tanda termina con la prueba del usuario en el iPhone.

**Tecnología:** Expo SDK 58, React Native 0.88, React 19.3, Expo Router, `react-native-svg`, `expo-linear-gradient`, `react-native-web`, `react-dom`, `@expo/metro-runtime` y `@expo-google-fonts`. Chrome en modo headless para las capturas.

**Spec:** `docs/superpowers/specs/2026-12-21-fase-2b-retoque-visual-design.md`. Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` §9, fila 2b.

## Restricciones globales

**Alcance**
- Sin funcionalidad nueva, sin rutas nuevas y sin cambios de comportamiento, de API ni de base de datos. Si el boceto muestra otra interacción, gana la actual. Del boceto se copia lo visual, incluido el tipo de control si hace lo mismo (spec §8.1).
- Solo se viste un estado que la pantalla ya tiene. Un estado que solo sale en el boceto no se crea, y se anota en la checklist (spec §8.2).
- No se pintan piezas de otras fases: «Elegir plan», «Publicar como plan», fotos, Cartera, gastos, grupo y valoraciones (spec §2).
- Sin modo oscuro.

**Fidelidad**
- Iguales al boceto: distribución, orden, márgenes, tamaños y pesos de letra, colores, radios, sombras, degradados, iconos y alturas de botones y filas (spec §5.4).
- Excepciones, que se anotan:
  - controles del sistema (calendario, selector de hora, mapa, teclado, alertas, hojas y barra de estado);
  - cuántos elementos hay y cómo de largos son los textos;
  - el dibujado propio de la web.

**Textos**
- Se mantienen los de la app.
- Se añaden los títulos y etiquetas del boceto que faltan.
- Un texto se cambia solo si el boceto dice lo mismo más claro. Cada cambio se lista en el informe de la tarea y su test se actualiza en el mismo commit.
- Los textos nuevos van en `apps/mobile/src/locales/es.json` y `en.json`.

**Tests**
- Ningún test de comportamiento se borra ni se debilita. Si cambia una consulta por texto o por rol, se actualiza el test, nunca se quita.
- Al terminar cada tarea, en verde: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` y `pnpm format:check`.

**Accesibilidad**
- Zonas táctiles de al menos 44 px (`controlHeight.min`).
- Se conservan todos los `accessibilityRole`, `accessibilityLabel` y `accessibilityActions` que ya existen.
- Nada con altura fija que contenga texto: se usa `minHeight`, para que el texto grande del sistema no se corte.

**Tipografía**
- Nunca `fontWeight` con una fuente propia: en Android se ignora. Cada peso es su propia familia (`fonts.*`) y los estilos de texto salen de `typography` (tarea 3).

**Dependencias**
- Solo con `npx expo install <paquete>` dentro de `apps/mobile`, o `pnpm add` con la misma versión en `packages/ui`.
- Ninguna de pago. Todas compatibles con Expo Go.

**Maqueta**
- Todo su código vive en `apps/mobile/src/maqueta/` y solo se carga si `process.env.EXPO_PUBLIC_MAQUETA === "1"`.
- El bundle de producción no debe contener la cadena centinela `MAQUETA_CENTINELA_7f3a`.
- `src/maqueta/` solo importa la parte pública de cada feature (`features/<x>/index.ts`) y de `lib/`. No se relajan las reglas de `pnpm boundaries`.

**Evidencias y git**
- Las capturas no se suben al repo. Van a `apps/mobile/.comparar/`, que se añade a `.gitignore`.
- Commits con rutas explícitas (`git add -- <rutas>`), nunca `-A`. Identidad: la de la config local de git.
- No se leen ni se imprimen `.env*` ni `.dev.vars`.

## Puntos que la revisión debe vigilar

1. **La maqueta se cuela en producción.** El bundle de Android exportado nunca contiene `MAQUETA_CENTINELA_7f3a`. La prueba es `check:maqueta` en la tarea 2, y corre en CI.
2. **Textos largos reales.** Un viaje con un nombre de 60 caracteres, un sitio con una dirección larga o un nombre de usuario largo no se salen ni se solapan: se recortan con `numberOfLines` o pasan a otra línea. Los datos de la maqueta incluyen esos casos (tarea 2) y las pruebas de `TripCard` y `ListRow` los cubren (tareas 4 y 5).
3. **Accesibilidad perdida al cambiar de pieza.** Cada pieza nueva tiene un test de su `accessibilityRole` y de su etiqueta, y los tests de pantalla siguen buscando por rol y etiqueta (tareas 4, 5 y 6–10).
4. **Pesos de letra en Android.** Un test de `@app/ui` falla si algún estilo de `typography` o de una pieza combina `fontWeight` con una familia propia (tarea 3).
5. **Texto grande del sistema.** Botones, filas y etiquetas no tienen `height` fija. Un test de `@app/ui` recorre los estilos de las piezas y falla si una pieza con texto usa `height` en vez de `minHeight` (tarea 5).

---

### Tarea 1: la app arranca en web

**Archivos:**
- Modificar: `apps/mobile/package.json`, con las dependencias web y el script `web`.
- Crear: `apps/mobile/src/lib/secureStore.ts`, que reexporta `getItemAsync`, `setItemAsync` y `deleteItemAsync` de `expo-secure-store`.
- Crear: `apps/mobile/src/lib/secureStore.web.ts`, con las mismas tres funciones sobre un `Map` en memoria y una función `seedSecureStore(entries: Record<string, string>): void`.
- Modificar: `apps/mobile/src/lib/session.ts` y `apps/mobile/src/lib/language.ts`, para que importen de `./secureStore` y no de `expo-secure-store`.
- Crear sustitutos web, junto al archivo nativo y con la misma interfaz exportada:
  - `apps/mobile/src/features/viajes/MapPickScreen.web.tsx` y cualquier otro uso de `react-native-maps`: un rectángulo `#DDE4E1` con el pin en el centro;
  - `apps/mobile/src/features/viajes/DateField.web.tsx`: un `<input type="date">` o `"time"` con `createElement` de `react-native-web`;
  - `apps/mobile/src/features/viajes/useDeviceLocation.web.ts`: permiso concedido, posición fija en Kioto (35.0116, 135.7681);
  - un sustituto web del uso de `expo-clipboard`, que devuelve `""`.
- Más sustitutos `.web` solo si el arranque falla. Por ejemplo, la lista arrastrable puede caer en web a una `FlatList` con los botones Subir y Bajar que ya existen. Cada sustituto se lista en el informe.

**Interfaces:**
- Produce: `secureStore` (`getItemAsync`, `setItemAsync`, `deleteItemAsync`) y `seedSecureStore`, este último solo en web.

- [ ] **Paso 1:** `cd apps/mobile && npx expo install react-native-web react-dom @expo/metro-runtime`.
- [ ] **Paso 2:** crea `secureStore.ts`. Cambia `session.ts` y `language.ts` para que importen de ahí. Ejecuta `pnpm --filter @app/mobile test`. Esperado: todo en verde, porque los `jest.mock("expo-secure-store")` siguen valiendo a través de la reexportación.
- [ ] **Paso 3:** crea `secureStore.web.ts` y los sustitutos web de mapas, fecha, ubicación y portapapeles.
- [ ] **Paso 4:** arranca `pnpm --filter @app/mobile exec expo start --web --port 8081` en segundo plano. Abre `http://localhost:8081` en Chrome. Esperado: la pantalla de entrar se pinta sin errores en la consola. Si falla, añade el sustituto `.web` que pida el error y repite.
- [ ] **Paso 5:** comprueba que la versión nativa no cambia: `pnpm --filter @app/mobile build` (exporta Android). Esperado: termina sin errores.
- [ ] **Paso 6:** `pnpm test && pnpm typecheck && pnpm lint && pnpm boundaries && pnpm format:check` en verde. Haz commit con los archivos tocados.

### Tarea 2: modo maqueta, comparador de capturas y centinela

**Archivos:**
- Crear: `apps/mobile/src/maqueta/index.ts`, que exporta `MAQUETA_CENTINELA = "MAQUETA_CENTINELA_7f3a"` y `installMaqueta(): { fetch: typeof fetch }`.
- Crear: `apps/mobile/src/maqueta/server.ts`, el servidor falso. Enruta por `"MÉTODO /v1/ruta/:param"`, guarda el estado en memoria y responde con los esquemas de `@app/contracts`.
- Crear: `apps/mobile/src/maqueta/fixtures.ts`, con los datos de ejemplo.
- Crear: `apps/mobile/src/maqueta/server.test.ts`.
- Modificar: `apps/mobile/src/lib/api.ts`. En `authedClient()`, si `process.env.EXPO_PUBLIC_MAQUETA === "1"`, `createAuthedClient(apiBaseUrl(), { fetch: require("../maqueta").installMaqueta().fetch })`. El `require` va dentro del `if`, para que Metro lo elimine en producción.
- Modificar: `apps/mobile/app/_layout.tsx` (o el punto de arranque). Con la maqueta activa y sin `?sesion=no` en la URL, llama a `seedSecureStore` con la sesión de ejemplo y la marca de términos aceptados, antes de que se cargue la sesión.
- Crear: `apps/mobile/scripts/check-maqueta.mjs`. Busca `MAQUETA_CENTINELA_7f3a` en `apps/mobile/dist/**`: sale con código 1 si aparece y con 0 si no. Si `dist/` no existe, falla.
- Crear: `apps/mobile/scripts/comparar.mjs` y `apps/mobile/comparar.json`.
- Modificar:
  - `apps/mobile/package.json`, con los scripts `maqueta`, `check:maqueta` y `comparar`;
  - `.github/workflows/ci.yml`, con un paso tras `pnpm build`: `pnpm --filter @app/mobile check:maqueta`;
  - `.gitignore`, para ignorar `apps/mobile/.comparar/`.

**Interfaces:**
- Consume: `seedSecureStore` (tarea 1) y `installFakeApi` de `apps/mobile/src/lib/testing.ts`, solo como referencia de estilo.
- Produce:
  - `pnpm --filter @app/mobile maqueta`, que ejecuta `expo start --web --port 8081` con las variables de entorno `EXPO_PUBLIC_MAQUETA=1`, `EXPO_PUBLIC_API_URL=http://maqueta.invalid`, `EXPO_PUBLIC_SENTRY_DSN=` y `EXPO_PUBLIC_APP_ENV=local`. Usa `cross-env` si ya está en el monorepo; si no, un `.mjs` que lance `expo` con `env`.
  - `pnpm --filter @app/mobile comparar [id…]`. Para cada entrada de `comparar.json` con la forma `{ "id": "mis-viajes", "ruta": "/mis-viajes", "boceto": "MisViajes.dc.html", "sesion": true }`, captura con Chrome headless el boceto (`file:///D:/…/disenos/<boceto>`) y la app (`http://localhost:8081<ruta>`, con `?sesion=no` si `sesion` es `false`). Usa `--headless=new --window-size=390,844 --virtual-time-budget=8000 --screenshot=<png>`, con Chrome en `C:/Program Files/Google/Chrome/Application/chrome.exe` o en la variable `CHROME_PATH`. Escribe `apps/mobile/.comparar/index.html` con cada par lado a lado, boceto a la izquierda.

**Datos de ejemplo** (`fixtures.ts`): imitan los bocetos y no los copian.
- Perfil «Marta Ruiz» con onboarding hecho y moneda EUR.
- Viaje **Kioto** en curso: empieza ayer y dura 4 días, en `Asia/Tokyo`, con 5 paradas el día de hoy y traslados entre ellas.
- Viaje **Lisboa** próximo (dentro de 58 días), sin paradas.
- Viaje **Oporto** pasado.
- Un viaje **archivado**.
- Un viaje con un nombre de 60 caracteres y una parada con una dirección de 120 caracteres (punto 2 de la revisión).
- Las fechas se calculan desde «hoy» al arrancar, nunca fijas.

- [ ] **Paso 1: tests del servidor falso**, en `server.test.ts`:

```ts
it("lista los viajes de ejemplo", async () => {
  const { fetch } = installMaqueta();
  const res = await fetch(new Request("http://maqueta.invalid/v1/viajes"));
  expect(res.status).toBe(200);
  // valida contra el esquema de respuesta de @app/contracts para GET /v1/viajes
  // e incluye "Kioto", "Lisboa" y "Oporto" entre los títulos
});
it("crear un viaje lo añade a la lista", async () => { /* POST y luego GET: aparece */ });
it("una ruta desconocida responde 404 con { error: { code: 'NOT_FOUND' } }", async () => { /* … */ });
it("los datos de ejemplo cumplen los esquemas de @app/contracts", () => { /* parse de cada fixture */ });
```

- [ ] **Paso 2:** ejecuta `pnpm --filter @app/mobile test -- maqueta`. Esperado: FAIL, porque `installMaqueta` no existe.
- [ ] **Paso 3:** implementa `server.ts`, `fixtures.ts` e `index.ts`. El servidor cubre todas las rutas que la app llama:
  - perfil, ajustes, legal, exportar y borrar;
  - viajes y paradas;
  - `lugares` (buscar, inverso, traslado y enlace), con respuestas fijas de Kioto;
  - `sistema/estado`;
  - identidad (entrar, registro, verificar y recuperar), que responde siempre con éxito.

  `index.ts` debe contener `MAQUETA_CENTINELA` en una cadena que el código use de verdad, por ejemplo en un `console.info` de arranque, para que el minificador no la quite.
- [ ] **Paso 4:** vuelve a ejecutar el test del paso 2. Esperado: PASS.
- [ ] **Paso 5:** conecta `api.ts` y el arranque. Comprueba en Chrome, con `pnpm --filter @app/mobile maqueta`:
  - `http://localhost:8081/mis-viajes` muestra Kioto, Lisboa y Oporto;
  - `http://localhost:8081/entrar?sesion=no` muestra la pantalla de entrar.
- [ ] **Paso 6: centinela.** Ejecuta `pnpm --filter @app/mobile build && pnpm --filter @app/mobile check:maqueta`. Esperado: sale con 0.
  - Después, prueba que el control detecta la fuga: exporta con `EXPO_PUBLIC_MAQUETA=1` a un directorio temporal y comprueba que el script, apuntando a ese directorio, sale con 1. El script acepta el directorio como primer argumento, y por defecto usa `dist`.
- [ ] **Paso 7: comparador.** Escribe `comparar.json` con una entrada por cada fila de la tabla del spec §6. Para una pantalla con dos bocetos, una entrada por boceto. Las rutas de viaje usan los ids fijos de `fixtures.ts`.
  - Ejecuta `pnpm --filter @app/mobile comparar mis-viajes entrar`. Esperado: `apps/mobile/.comparar/index.html` con 2 pares.
- [ ] **Paso 8:** las comprobaciones de las restricciones globales en verde. Haz commit.

### Tarea 3: tokens, tipografía e iconos

**Archivos:**
- Modificar: `packages/ui/src/tokens.ts` y `packages/ui/src/tokens.test.ts`.
- Modificar: `apps/mobile/app/_layout.tsx`, para cargar las fuentes.
- Crear: `packages/ui/src/Icon.tsx`, `packages/ui/src/icons.ts` y `packages/ui/src/Icon.test.tsx`.
- Crear: `packages/ui/src/styleRules.test.ts`.
- Modificar: `packages/ui/package.json`, con `react-native-svg` y `expo-linear-gradient` como `peerDependencies` y `devDependencies`, en la misma versión que `apps/mobile`. Instálalas en la app con `npx expo install react-native-svg expo-linear-gradient`.
- Modificar: `packages/ui/src/index.ts`.

**Interfaces:**
- Produce:
  - `fonts`: `{ body: "Inter", bodyMedium: "Inter-Medium", bodySemibold: "Inter-SemiBold", bodyBold: "Inter-Bold", heading: "SpaceGrotesk", headingMedium: "SpaceGrotesk-Medium", headingSemibold: "SpaceGrotesk-SemiBold" }`. `heading` sigue siendo el peso 700. El nombre de cada familia es la clave que se registra en `useFonts` con `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`, `SpaceGrotesk_500Medium` y `SpaceGrotesk_600SemiBold`.
  - `typography`: un registro `{ [nombre]: { fontFamily, fontSize, lineHeight, letterSpacing? } }`, con un nombre por cada estilo de texto que se repite en los bocetos (por ejemplo `largeTitle`, `title`, `headline`, `body`, `bodyStrong`, `label`, `caption`, `tab`).
  - `colors`: los actuales más los que faltan en los bocetos, como `danger`, `dangerLight`, `warning`, `white` y `overlay`.
  - `shadows`: un registro `{ [nombre]: ViewStyle }` con `shadowColor`, `shadowOffset`, `shadowOpacity`, `shadowRadius` y `elevation`.
  - `coverGradients: readonly (readonly [string, string])[]`, la paleta de degradados de las portadas de los bocetos, por ejemplo `["#E9B8A2", "#B8574A"]` y `["#F2D28B", "#D9772E"]`.
  - `coverGradientFor(id: string): readonly [string, string]`.
  - `Icon({ name, size = 24, color = colors.text, strokeWidth = 1.8 }: IconProps)`, con `name: IconName`.

**Cómo sacar los valores:** cuenta en los `disenos/*.dc.html` de la tabla del spec §6 cada combinación de `font-size`, `line-height`, `font-weight`, `font-family`, `color`, `box-shadow` y `linear-gradient` (con un script desechable en el scratchpad, que no se sube al repo). Cada token de `typography`, `shadows` y `coverGradients` es un valor que se repite. Los que salen una sola vez se resuelven con el token más cercano. La tabla de recuentos va en el informe de la tarea.

**Iconos:** copia los `<path>`, `<circle>`, `<rect>` y `<polyline>` de los `<svg viewBox="0 0 24 24">` de esos bocetos a `icons.ts`, como `Record<IconName, IconShape[]>`. El nombre de cada icono describe el dibujo, no la pantalla: `plus`, `chevron-left`, `chevron-right`, `compass`, `bookmark`, `suitcase`, `user`, `calendar`, `map-pin`, `clock`, `search`, `link`, `trash`, `archive`, `settings`… La lista final va en el informe.

- [ ] **Paso 1: tests que fallan.**

```ts
// tokens.test.ts
it("coverGradientFor es estable y está en la paleta", () => {
  expect(coverGradientFor("abc")).toEqual(coverGradientFor("abc"));
  expect(coverGradients).toContainEqual(coverGradientFor("abc"));
});
it("coverGradientFor reparte ids distintos", () => {
  const ids = Array.from({ length: 50 }, (_, i) => `id-${i}`);
  expect(new Set(ids.map((id) => coverGradientFor(id).join())).size).toBeGreaterThan(1);
});
// styleRules.test.ts: punto 4 de la revisión
it("ningún estilo de typography usa fontWeight", () => {
  for (const style of Object.values(typography)) expect(style).not.toHaveProperty("fontWeight");
});
// Icon.test.tsx
it("pinta un Svg sin accesibilidad propia (decorativo)", () => { /* render <Icon name="plus" />: importantForAccessibility="no-hide-descendants" o accessibilityElementsHidden */ });
it("todo IconName tiene al menos una forma", () => { /* Object.values(icons).every(s => s.length > 0) */ });
```

- [ ] **Paso 2:** `pnpm --filter @app/ui test`. Esperado: FAIL.
- [ ] **Paso 3:** implementa los tokens, los iconos y `Icon`. `coverGradientFor` usa un hash FNV-1a de 32 bits del id, en módulo con la longitud de la paleta. Carga las fuentes nuevas en `_layout.tsx`. Cambia `Button` y `Text`, que hoy usan `fontWeight: "600"`, para que usen `typography`.
- [ ] **Paso 4:** `pnpm --filter @app/ui test`. Esperado: PASS. Comprueba también `pnpm --filter @app/mobile test`.
- [ ] **Paso 5:** las comprobaciones globales en verde. Haz commit.

### Tarea 4: piezas de `@app/ui`, parte 1 (cabeceras, botones, campos, filas y estados)

**Archivos:**
- Crear en `packages/ui/src/`: `ScreenHeader.tsx`, `LargeTitle.tsx`, `TextField.tsx`, `ListRow.tsx` (que también exporta `ListSection`), `StateView.tsx` y `Banner.tsx`, cada uno con su `*.test.tsx`.
- Modificar: `Button.tsx`, `Button.test.tsx`, `Card.tsx` e `index.ts`.

**Interfaces** (los nombres de las props los fija esta tarea; los que se dan aquí son obligatorios):
- `Button`: `{ label, onPress, variant?: "primary" | "secondary" | "danger" | "text", icon?: IconName, disabled?, loading?, accessibilityLabel? }`. Con `loading`, el botón muestra un indicador y queda deshabilitado.
- `ScreenHeader`: `{ title: string, onBack?: () => void, backLabel: string, action?: { icon: IconName; label: string; onPress: () => void } }`. Atrás es un botón con la etiqueta de `backLabel`. El título es `accessibilityRole="header"`.
- `LargeTitle`: `{ title: string, action?: { label: string; icon?: IconName; onPress: () => void } }`. El título es `accessibilityRole="header"`.
- `TextField`: `{ label, value, onChangeText, error?, help?, ...TextInputProps }`. La etiqueta es visible y además va en `accessibilityLabel`. El error se anuncia (`accessibilityLiveRegion="polite"`).
- `ListSection`: `{ title?: string, children }`.
- `ListRow`: `{ label, value?, icon?: IconName, onPress?, tone?: "default" | "danger", trailing?: "chevron" | "check" | ReactNode, accessibilityHint? }`. Con `onPress`, su rol es `button`. Con `trailing="check"`, su estado es `{ selected: true }`. La etiqueta usa `numberOfLines={2}` y el valor `numberOfLines={1}`.
- `StateView`: `{ icon: IconName, tone?: "accent" | "danger" | "neutral", title, body?, primary?: { label; onPress }, secondary?: { label; onPress } }`.
- `Banner`: `{ tone: "info" | "warning" | "danger", text, action?: { label; onPress } }`, con `accessibilityRole="alert"`.

Medidas, colores, radios y sombras de cada pieza: los de su boceto de referencia del spec §5.2. Compruébalos con una pantalla de prueba solo de la maqueta (`apps/mobile/app/maqueta-piezas.tsx`, que se borra en la tarea 10), comparada en Chrome con el boceto.

- [ ] **Paso 1: tests que fallan.** Para cada pieza, comprueba su rol, su etiqueta, el `onPress` y su estado deshabilitado, seleccionado o con error. Por ejemplo:

```tsx
it("ListRow con onPress es un botón con su etiqueta y llama a onPress", () => {
  const onPress = jest.fn();
  render(<ListRow label="Idioma" value="Español" onPress={onPress} />);
  fireEvent.press(screen.getByRole("button", { name: /Idioma/ }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
it("ListRow recorta un valor largo a una línea", () => {
  render(<ListRow label="Correo" value={"x".repeat(120)} />);
  expect(screen.getByText("x".repeat(120)).props.numberOfLines).toBe(1);
});
it("Button loading está deshabilitado y no llama a onPress", () => { /* … */ });
it("TextField anuncia el error", () => { /* getByText(error) y accessibilityLiveRegion */ });
```

- [ ] **Paso 2:** `pnpm --filter @app/ui test`. Esperado: FAIL.
- [ ] **Paso 3:** implementa las piezas con `typography`, `colors`, `shadows`, `radius`, `spacing` e `Icon`, sin valores sueltos.
- [ ] **Paso 4:** `pnpm --filter @app/ui test`. Esperado: PASS. Revisa la pantalla de prueba en la maqueta frente a los bocetos 27 (filas), 24 (campos y botones), 54 (estado) y 44 (cabecera).
- [ ] **Paso 5:** las comprobaciones globales en verde. Haz commit.

### Tarea 5: piezas de `@app/ui`, parte 2 (pestañas, etiquetas, tarjeta de viaje y barra inferior)

**Archivos:**
- Crear en `packages/ui/src/`: `SegmentedTabs.tsx`, `StatusBadge.tsx`, `TripCard.tsx` y `TabBar.tsx`, cada uno con su test.
- Modificar: `packages/ui/src/styleRules.test.ts` (punto 5 de la revisión) e `index.ts`.

**Interfaces:**
- `SegmentedTabs<T extends string>`: `{ items: { value: T; label: string }[], value: T, onChange: (v: T) => void, variant?: "pills" | "underline" }`. Las pastillas son el estilo de «Todos / Próximos / Pasados» (boceto 16) y el subrayado el de los días del Timeline (boceto 2). Cada opción tiene `accessibilityRole="tab"` y `accessibilityState={{ selected }}`, y el contenedor `accessibilityRole="tablist"`.
- `StatusBadge`: `{ label: string, tone: "accent" | "neutral" | "warning" | "danger" }`.
- `TripCard`: `{ id: string, title: string, dates: string, subtitle?: string, badge?: { label; tone }, onPress, accessibilityLabel? }`. Es la portada con el degradado `coverGradientFor(id)` (`expo-linear-gradient`) y la capa oscura de abajo del boceto 16. El título usa `numberOfLines={2}` y el subtítulo `numberOfLines={1}`. Su rol es `button`.
- `TabBar`: es compatible con la prop `tabBar` de `Tabs` de Expo Router (`BottomTabBarProps`).
  - Recibe `icons: Record<string, IconName>`, por nombre de ruta.
  - Pinta el icono y la etiqueta como en la barra de los bocetos 16 y 26.
  - Respeta el margen inferior de `react-native-safe-area-context`.
  - Cada pestaña tiene `accessibilityRole="tab"` y su estado `selected`.

- [ ] **Paso 1: tests que fallan.**

```tsx
it("SegmentedTabs marca la opción elegida y cambia al pulsar", () => { /* getByRole("tab",{name:"Próximos"}) selected false, press → onChange("upcoming") */ });
it("TripCard recorta un título de 60 caracteres a dos líneas y usa el degradado del id", () => { /* numberOfLines 2; LinearGradient colors == coverGradientFor(id) */ });
it("TabBar navega a la pestaña pulsada", () => { /* props falsas de BottomTabBarProps; navigation.navigate llamado con la ruta */ });
// styleRules.test.ts: punto 5 de la revisión
it("ninguna pieza con texto usa height fija", () => { /* recorre StyleSheet de cada pieza exportada; ningún estilo de contenedor de texto tiene 'height' */ });
```

  Para que la última prueba se pueda hacer, cada pieza exporta sus estilos como `styles` con nombre (`export const styles = StyleSheet.create(...)`) desde su archivo. No se exportan desde `index.ts`.
- [ ] **Paso 2:** `pnpm --filter @app/ui test`. Esperado: FAIL.
- [ ] **Paso 3:** implementa las piezas.
- [ ] **Paso 4:** `pnpm --filter @app/ui test`. Esperado: PASS. Compáralas en la pantalla de prueba de la maqueta con los bocetos 16 y 2.
- [ ] **Paso 5:** las comprobaciones globales en verde. Haz commit.

### Proceso común de las tareas de pantallas (6 a 10)

Para cada pantalla de la tarea:
1. Abre su boceto o bocetos de `comparar.json`.
2. Rehaz la pantalla con las piezas de `@app/ui`. Borra los estilos propios que una pieza ya cubre, y las piezas locales que se queden sin uso (por ejemplo, en `features/perfil/ui.tsx` y `features/viajes/ui.tsx`). Lo que solo usa esa feature se queda en su carpeta, construido con piezas de `@app/ui`.
3. Ejecuta `pnpm --filter @app/mobile comparar <ids>` con la maqueta arrancada. Abre `.comparar/index.html` en Chrome y corrige hasta que las capturas coincidan, salvo las excepciones de las restricciones globales.
4. Mantén todos los tests de la pantalla. Si un test busca un texto que cambió, actualiza la consulta en el mismo commit.

El informe de cada tarea incluye:
- la lista de pantallas con su estado: «igual» o «igual salvo…»;
- cada excepción con su motivo;
- cada texto cambiado (antes → después);
- cada estado del boceto que no se crea (spec §8.2).

Al final de las tareas 7, 8 y 10 se cierra una tanda. El controlador:
- arranca Expo para el iPhone (`pnpm exec expo start --tunnel` en `apps/mobile`, con `.env.local` de staging);
- pide al usuario la prueba de la tanda y sigue con la siguiente tarea mientras tanto;
- convierte lo que el usuario pida corregir en una ronda de arreglos de esa tanda.

### Tarea 6: tanda 1, parte 1 (acceso y primeros pasos)

**Pantallas** (bocetos del spec §6):
- `(auth)/entrar` (24);
- `(auth)/crear-cuenta` (47);
- `(auth)/verificar` (48);
- `(auth)/recuperar` (49 y 88);
- `(auth)/nueva-clave` (89);
- `(auth)/clave-cambiada` (81);
- `primeros-pasos` (25);
- términos al registrarse, `RootTermsGate` y Google (91);
- `legal/[doc]` (123–126).

**Archivos:** las pantallas de `apps/mobile/src/features/identidad/` y `perfil/OnboardingScreen.tsx`, con sus tests. `AuthLayout.tsx` pasa a usar las piezas.

- [ ] **Paso 1:** aplica el proceso común a cada pantalla.
- [ ] **Paso 2:** `pnpm --filter @app/mobile test` en verde y las comprobaciones globales. Haz commit, uno por pantalla o por grupo pequeño.

### Tarea 7: tanda 1, parte 2 (perfil y ajustes)

**Pantallas:**
- `(tabs)/perfil` (26);
- `ajustes/index` (27);
- `ajustes/privacidad` (28);
- `ajustes/editar-perfil` (108);
- `ajustes/correo-clave` (109);
- `ajustes/cuentas` (110);
- `ajustes/idioma` (111);
- `ajustes/moneda` (112);
- `ajustes/notificaciones` (113);
- `ajustes/legal`;
- `ajustes/descargar-datos` (93 y 83);
- `ajustes/eliminar-cuenta` (92);
- `ajustes/cuenta-eliminada` (84).

**Archivos:** `apps/mobile/src/features/perfil/*Screen.tsx` y `ui.tsx`, con sus tests.

- [ ] **Paso 1:** aplica el proceso común.
- [ ] **Paso 2:** las comprobaciones globales en verde. Haz commit. **Cierre de la tanda 1** (prueba del usuario en el iPhone).

### Tarea 8: tanda 2 (Mis viajes)

**Pantallas:**
- la barra inferior `(tabs)/_layout`: `TabBar` con los iconos de los bocetos y sin `tabBarIcon: () => null`;
- `(tabs)/mis-viajes` (16, y 40 cuando está vacío);
- `(tabs)/descubrir` y `(tabs)/guardados`: `StateView` con un texto de «próximamente» que ya exista. Si no existe, se añade en es y en;
- `viajes/nuevo` y `viajes/crear` (17);
- `viajes/[tripId]/ficha` y `editar` (44);
- `archivar` y `archivado` (69 y 76);
- `eliminar` y `viajes/eliminado` (71 y 78).

**Archivos:**
- `apps/mobile/app/(tabs)/_layout.tsx`;
- en `apps/mobile/src/features/viajes/`: `TripsListScreen`, `TripsEmptyState`, `NewTripScreen`, `TripFormScreen`, `DestinationPicker`, `DateField`, `TripDetailsScreen`, `ArchiveTripScreen`, `TripArchivedScreen`, `DeleteTripScreen` y `TripDeletedScreen`, con sus tests;
- `apps/mobile/app/(tabs)/tabs.test.tsx`.

El estado de cada viaje en `TripCard` («En curso», «Próximo», «Pasado» o «Archivado») sale de los datos que la lista ya calcula. No se añade ningún dato nuevo. El subtítulo del boceto («Plan de…», «38 fotos») es de otras fases y no se pinta.

- [ ] **Paso 1:** aplica el proceso común.
- [ ] **Paso 2:** las comprobaciones globales en verde. Haz commit. **Cierre de la tanda 2.**

### Tarea 9: tanda 3, parte 1 (itinerario, Timeline y parada)

**Pantallas:**
- `viajes/[tripId]/itinerario` (52 y 96);
- `viajes/[tripId]/index` y `dia/[dayNumber]` (2, 142 y 143);
- `viajes/[tripId]/parada/[stopId]` (1).

**Archivos:** `ItineraryScreen`, `ItineraryEditScreen`, `ItineraryParts`, `TimelineScreen`, `StopCardScreen` y `StopForm`, con sus tests. La fila del Timeline y el bloque de traslado son piezas locales de `features/viajes/`.

Las acciones de arrastrar, Subir y Bajar, y el orden y la regla de horas no cambian. Los tests de reordenar siguen en verde sin tocar lo que comprueban.

- [ ] **Paso 1:** aplica el proceso común.
- [ ] **Paso 2:** las comprobaciones globales en verde. Haz commit.

### Tarea 10: tanda 3, parte 2 (añadir sitio, Hoy y estados del sistema)

**Pantallas:**
- `viajes/[tripId]/sitio` (20);
- `sitio-mapa` (106);
- `sitio-enlace` (107);
- `viajes/[tripId]/hoy` (3, y 90 sin permiso);
- `StateScreen` y `ApiStatusBanner` (53 y 98).

**Archivos:**
- `AddPlaceScreen`, `MapPickScreen` (también el `.web`), `PasteLinkScreen`, `LocationPanel` y `TodayScreen`, con sus tests;
- `apps/mobile/src/features/sistema/StateScreen.tsx` y `ApiStatusBanner.tsx`;
- borrar `apps/mobile/app/maqueta-piezas.tsx`.

La atribución «© OpenStreetMap · Búsqueda: Nominatim» sigue visible y legible.

- [ ] **Paso 1:** aplica el proceso común.
- [ ] **Paso 2:** comprueba que nadie usa `colors`, tamaños de letra ni `fontWeight` sueltos en las pantallas. Ejecuta `rg -n "fontWeight|fontSize: [0-9]|#[0-9A-Fa-f]{6}" apps/mobile/app apps/mobile/src --glob '!**/*.test.*' --glob '!**/maqueta/**'`. Esperado: sin resultados, o cada resultado justificado en el informe.
- [ ] **Paso 3:** las comprobaciones globales en verde. Haz commit. **Cierre de la tanda 3.**

### Tarea 11: cierre

**Archivos:**
- Crear: `docs/fases/fase-2b-checklist.md`. Incluye:
  - una fila por pantalla del spec §6, con su estado, sus excepciones y el visto bueno del iPhone por tanda;
  - los textos cambiados;
  - los estados de boceto no creados;
  - el centinela;
  - el recuento de tests;
  - el CI;
  - el despliegue.
- Modificar:
  - `README.md`, con cómo arrancar la maqueta y cómo usar `comparar`;
  - `apps/mobile/README.md`, si existe;
  - el spec de arquitectura §9, si algo de la fila 2b cambió.

- [ ] **Paso 1:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, `pnpm format:check`, `pnpm build` y `pnpm --filter @app/mobile check:maqueta`, todos en verde. Los recuentos van a la checklist.
- [ ] **Paso 2:** ejecuta `pnpm --filter @app/mobile comparar`, con todas las pantallas, como evidencia final local. No se sube.
- [ ] **Paso 3:** escribe la checklist y la documentación. Haz commit.
- [ ] **Paso 4:** el controlador hace la revisión de toda la rama, abre la PR y, tras el merge del usuario, etiqueta `v0.3.1` con su sí.
