import type { ViewStyle } from "react-native";

export const colors = {
  background: "#F3F5F4",
  text: "#10231F",
  accent: "#0B6E5F",
  accentLight: "#DCEFEA",
  border: "#DDE4E1",
  textSecondary: "#52625E",
  // Añadidos de los bocetos de la fase 2b.
  textBody: "#2A3B37",
  borderStrong: "#B8C7C2",
  borderInput: "#9DB1AB",
  danger: "#D63A1F",
  dangerLight: "#FCE6E1",
  warning: "#8A5A00",
  warningLight: "#FBEFD0",
  white: "#FFFFFF",
  overlay: "rgba(16,35,31,.8)",
  overlayLight: "rgba(16,35,31,.25)",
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
  largeTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 31 },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 29 },
  heading: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 26 },
  headline: { fontFamily: fonts.heading, fontSize: 19, lineHeight: 21 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 14.5, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 15, lineHeight: 20 },
  bodySmall: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19 },
  secondary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bodySemibold, fontSize: 14, lineHeight: 18 },
  labelSmall: { fontFamily: fonts.bodySemibold, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  captionSmall: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 16 },
  captionStrong: { fontFamily: fonts.bodySemibold, fontSize: 12.5, lineHeight: 16 },
  tab: { fontFamily: fonts.bodyMedium, fontSize: 11.5, lineHeight: 14 },
  tabActive: { fontFamily: fonts.bodySemibold, fontSize: 11.5, lineHeight: 14 },
  micro: { fontFamily: fonts.body, fontSize: 10, lineHeight: 12 },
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

// `linear-gradient(160deg, …)` de CSS sobre un cuadro: `start`/`end` para `LinearGradient`.
export const coverGradientPoints = {
  start: { x: 0.33, y: 0.03 },
  end: { x: 0.67, y: 0.97 },
} as const;

// Degradado para que el texto se lea sobre la portada (`to top`, de transparente a oscuro).
export const coverScrim = ["rgba(16,35,31,0)", "rgba(16,35,31,.8)"] as const;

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

export const radius = { sm: 14, md: 16, lg: 18 } as const;

export const controlHeight = { min: 44, default: 48 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
