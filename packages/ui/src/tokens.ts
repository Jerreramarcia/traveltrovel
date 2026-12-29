import type { ViewStyle } from "react-native";
import { colors, radius, spacing } from "./palette";

export { colors, radius, spacing };

// Cada peso es su propia familia: el peso suelto con una fuente propia se ignora en Android.
// Los nombres son las claves con que la app registra las fuentes en `useFonts`
// (@expo-google-fonts/inter y @expo-google-fonts/space-grotesk).
export const fonts = {
  body: "Inter",
  bodyMedium: "Inter-Medium",
  bodySemibold: "Inter-SemiBold",
  bodyBold: "Inter-Bold",
  heading: "SpaceGrotesk",
} as const;

type TypographyStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
};

// Estilos de texto que se repiten en los bocetos (recuento en el informe de la tarea 3).
export const typography = {
  // Título sobre la foto del Plan del viaje (boceto TimelineFoto).
  heroTitle: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 34 },
  display: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 33 },
  largeTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 31 },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 29 },
  heading: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 26 },
  headline: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 21 },
  // Título de un diálogo (boceto Descartar).
  dialogTitle: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 23 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyText: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21 },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 14.5, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 20 },
  // Título de las tarjetas de opción (Nuevo viaje).
  optionTitle: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 21 },
  // Título de las filas de la ficha del viaje.
  rowTitle: { fontFamily: fonts.bodySemibold, fontSize: 14.5, lineHeight: 20 },
  // Mes del calendario de fechas.
  monthTitle: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 21 },
  bodySmall: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19 },
  secondary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bodySemibold, fontSize: 14, lineHeight: 18 },
  labelSmall: { fontFamily: fonts.bodySemibold, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  captionSmall: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 16 },
  captionStrong: { fontFamily: fonts.bodySemibold, fontSize: 12.5, lineHeight: 16 },
  // Inicial del avatar (72 y 64) y cifra de los contadores del perfil.
  avatarInitial: { fontFamily: fonts.bodySemibold, fontSize: 34, lineHeight: 40 },
  avatarInitialSmall: { fontFamily: fonts.bodySemibold, fontSize: 30, lineHeight: 36 },
  stat: { fontFamily: fonts.heading, fontSize: 20, lineHeight: 22 },
  // Texto de una pestaña (bocetos TimelineFoto y PlanUsar).
  tabLabel: { fontFamily: fonts.bodySemibold, fontSize: 11.5, lineHeight: 16 },
  footnote: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16 },
  // Traslado entre paradas (12) y etiqueta de los datos de una parada (13, medio).
  captionTiny: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  chipLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  // Hora de una fila (12, seminegrita) y etiqueta en mayúsculas de la tarjeta de «Hoy».
  captionTinyStrong: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16 },
  eyebrow: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.5 },
} as const satisfies Record<string, TypographyStyle>;

export const shadows = {
  raised: {
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  // Tarjeta que monta sobre una foto (los días del Plan del viaje, boceto TimelineFoto).
  floating: {
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  },
  sheet: {
    shadowColor: colors.text,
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

// Capa oscura de la foto del Plan del viaje (`180deg`: casi clara hasta el 30 %, .65 abajo).
export const photoHeroScrim = {
  colors: ["rgba(16,35,31,.05)", "rgba(16,35,31,.05)", "rgba(16,35,31,.65)"],
  locations: [0, 0.3, 1],
} as const;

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

// `compact` son las acciones pequeñas de cabecera (40): su zona táctil se amplía con `hitSlop`.
export const controlHeight = { compact: 40, min: 44, default: 48, row: 46, tall: 52 } as const;

// Opacidad de lo que está desactivado (botones, filas y acciones sin red o sin permiso).
export const opacity = { disabled: 0.5 } as const;

// Tamaños de icono de los bocetos: acciones (16), texto (18), filas y botones (20), atrás (22),
// pestañas con texto (24) y solo con icono (28), y estado (34).
export const iconSize = {
  action: 16,
  text: 18,
  row: 20,
  back: 22,
  tabLabeled: 24,
  tabOnly: 28,
  state: 34,
} as const;

// `mark` es el borde de las marcas de selección (2) y `tile` el de las tarjetas elegidas (3).
export const borderWidth = { thin: 1, strong: 1.5, mark: 2, tile: 3 } as const;

// Círculo del icono de las pantallas de estado (72) y su radio.
export const stateBadge = { size: 72, radius: 36 } as const;

// Medidas de piezas grandes de los bocetos: cápsula flotante de pestañas (56) con su resalte (64
// de ancho), barra de pestañas del viaje pegada abajo (76, boceto TimelineFoto), portada de viaje (134), la separación entre
// portadas (9), la portada de la ficha del viaje (116), la cabecera de Entrar
// (232), la portada de una parada (270), la tarjeta de interés de primeros pasos (72), la fila de
// opción de Notificaciones (56) y la tarjeta de Privacidad (76). Se usan como `minHeight`.
export const layout = {
  tabCapsule: 56,
  tabPill: 64,
  tabDocked: 76,
  tripCard: 134,
  tripCardGap: 9,
  tripHero: 116,
  authHero: 232,
  stopHero: 270,
  interestTile: 72,
  settingRow: 56,
  settingCard: 76,
} as const;
