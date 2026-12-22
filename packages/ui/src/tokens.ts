import type { ViewStyle } from "react-native";

export const colors = {
  background: "#F3F5F4",
  text: "#10231F",
  accent: "#0B6E5F",
  accentLight: "#DCEFEA",
  // Fondo de la opción marcada en las tarjetas de Privacidad (boceto 28).
  accentTint: "#EEF7F5",
  accentDark: "#0B4F45",
  border: "#DDE4E1",
  textSecondary: "#52625E",
  // Añadidos de los bocetos de la fase 2b.
  textBody: "#2A3B37",
  borderStrong: "#B8C7C2",
  borderInput: "#9DB1AB",
  // Botón principal de los bocetos: mismo rojo que `danger`, con otro uso.
  cta: "#D63A1F",
  danger: "#D63A1F",
  dangerLight: "#FCE6E1",
  warning: "#8A5A00",
  warningLight: "#FBEFD0",
  white: "#FFFFFF",
  // Botón «Apple» de los bocetos de acceso.
  black: "#000000",
  // Fondo de la etiqueta neutra (boceto 16).
  neutralLight: "#E4EAE8",
  overlay: "rgba(16,35,31,.8)",
  overlayLight: "rgba(16,35,31,.25)",
  overlayClear: "rgba(16,35,31,0)",
  // Texto sobre la tarjeta oscura de «Hoy» (boceto 3): la etiqueta verde y el texto atenuado.
  onDarkAccent: "#9FD6C9",
  onDarkMuted: "#C9D8D3",
} as const;

// Cada peso es su propia familia: el peso suelto con una fuente propia se ignora en Android.
// Los nombres son las claves con que la app registra las fuentes en `useFonts`
// (@expo-google-fonts/inter y @expo-google-fonts/space-grotesk).
export const fonts = {
  body: "Inter",
  bodyMedium: "Inter-Medium",
  bodySemibold: "Inter-SemiBold",
  bodyBold: "Inter-Bold",
  heading: "SpaceGrotesk",
  headingMedium: "SpaceGrotesk-Medium",
  headingSemibold: "SpaceGrotesk-SemiBold",
} as const;

type TypographyStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
};

// Estilos de texto que se repiten en los bocetos (recuento en el informe de la tarea 3).
export const typography = {
  display: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 33 },
  largeTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 31 },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 29 },
  heading: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 26 },
  headline: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 21 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyText: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21 },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 14.5, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 20 },
  // Título de las tarjetas de opción (Nuevo viaje).
  optionTitle: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 21 },
  // Título de las filas de la ficha del viaje.
  rowTitle: { fontFamily: fonts.bodySemibold, fontSize: 14.5, lineHeight: 20 },
  bodySmall: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19 },
  secondary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bodySemibold, fontSize: 14, lineHeight: 18 },
  labelSmall: { fontFamily: fonts.bodySemibold, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  captionSmall: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 16 },
  captionStrong: { fontFamily: fonts.bodySemibold, fontSize: 12.5, lineHeight: 16 },
  tab: { fontFamily: fonts.bodyMedium, fontSize: 11.5, lineHeight: 14 },
  tabActive: { fontFamily: fonts.bodySemibold, fontSize: 11.5, lineHeight: 14 },
  // Inicial del avatar (72 y 64) y cifra de los contadores del perfil.
  avatarInitial: { fontFamily: fonts.bodySemibold, fontSize: 34, lineHeight: 40 },
  avatarInitialSmall: { fontFamily: fonts.bodySemibold, fontSize: 30, lineHeight: 36 },
  stat: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 22 },
  footnote: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16 },
  // Traslado entre paradas (12) y etiqueta de los datos de una parada (13, medio).
  captionTiny: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  chipLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  micro: { fontFamily: fonts.body, fontSize: 10, lineHeight: 12 },
  // Hora de una fila (12, seminegrita) y etiqueta en mayúsculas de la tarjeta de «Hoy».
  captionTinyStrong: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16 },
  eyebrow: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.5 },
} as const satisfies Record<string, TypographyStyle>;

export const shadows = {
  raised: {
    shadowColor: "#10231F",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  sheet: {
    shadowColor: "#10231F",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
  },
} as const satisfies Record<string, ViewStyle>;

// Paleta de degradados de las portadas (160deg en los bocetos), de arriba a abajo.
export const coverGradients: readonly (readonly [string, string])[] = [
  ["#E9B8A2", "#B8574A"],
  ["#BFD8A8", "#5E8F52"],
  ["#F2D28B", "#D9772E"],
  ["#A9C8E8", "#3E6FA8"],
  ["#C9B8E8", "#6A4FA8"],
  ["#F0C9A0", "#C2693A"],
  ["#F5E39A", "#D9A31F"],
];

// Degradado de la ilustración de «Aún no tienes viajes» (boceto 40): el de la tercera portada.
export const coverGradientEmpty: readonly [string, string] = coverGradients[2] ?? [
  "#F2D28B",
  "#D9772E",
];

// `linear-gradient(160deg, …)` de CSS sobre un cuadro: `start`/`end` para `LinearGradient`.
export const coverGradientPoints = {
  start: { x: 0.33, y: 0.03 },
  end: { x: 0.67, y: 0.97 },
} as const;

// Degradado para que el texto se lea sobre la portada (`to top`, de transparente a oscuro).
export const coverScrim = ["rgba(16,35,31,0)", "rgba(16,35,31,.88)"] as const;

// Capa oscura de la cabecera de Entrar (`to top`: .78 abajo, .05 desde el 70 %).
export const heroScrim = {
  colors: ["rgba(16,35,31,.78)", "rgba(16,35,31,.05)", "rgba(16,35,31,.05)"],
  locations: [0, 0.7, 1],
} as const;

// FNV-1a de 32 bits: el mismo id da siempre la misma portada.
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function coverGradientFor(id: string): readonly [string, string] {
  return coverGradients[fnv1a(id) % coverGradients.length] as readonly [string, string];
}

// `input` es el campo de texto (12), `hero` la cabecera de Entrar (28), `pill` los botones (24)
// y `chip` las acciones compactas (20).
export const radius = { input: 12, hero: 28, sm: 14, md: 16, lg: 18, chip: 20, pill: 24 } as const;

// `compact` son las acciones pequeñas de cabecera (40): su zona táctil se amplía con `hitSlop`.
export const controlHeight = { compact: 40, min: 44, default: 48, row: 46 } as const;

// Los intermedios (`xs2`, `sm2`…) son los espacios de 6, 10, 14, 18, 20 y 22 que usan los bocetos.
export const spacing = {
  xxs: 2,
  xxs2: 3,
  xs: 4,
  xs2: 6,
  sm: 8,
  sm2: 10,
  md: 12,
  md2: 14,
  lg: 16,
  lg2: 18,
  lg3: 20,
  lg4: 22,
  xl: 24,
} as const;

// Tamaños de icono de los bocetos: acciones (16), texto (18), filas y botones (20), atrás (22)
// pestañas con texto (24), pestañas solo con icono (28) y estado (34).
export const iconSize = {
  action: 16,
  text: 18,
  row: 20,
  back: 22,
  tab: 24,
  tabOnly: 28,
  state: 34,
} as const;

// `mark` es el borde de las marcas de selección (2) y `tile` el de las tarjetas elegidas (3).
export const borderWidth = { thin: 1, strong: 1.5, mark: 2, tile: 3 } as const;

// Círculo del icono de las pantallas de estado (72) y su radio.
export const stateBadge = { size: 72, radius: 36 } as const;

// Medidas de piezas grandes de los bocetos: barra inferior (72), cápsula flotante de pestañas (56) con su resalte (64 de ancho), portada de viaje (134), la
// capa oscura de su parte baja (83), la separación entre portadas (9), la portada de la ficha del
// viaje (116) con la suya (71), la cabecera de Entrar (232), la portada de una parada (270), la tarjeta de interés de primeros
// pasos (72), la fila de opción de Notificaciones (56) y la tarjeta de Privacidad (76). Se usan
// como `minHeight`.
export const layout = {
  tabBar: 72,
  tabCapsule: 56,
  tabPill: 64,
  tripCard: 134,
  tripCardScrim: 83,
  tripCardGap: 9,
  tripHero: 116,
  tripHeroScrim: 71,
  authHero: 232,
  stopHero: 270,
  interestTile: 72,
  settingRow: 56,
  settingCard: 76,
} as const;
