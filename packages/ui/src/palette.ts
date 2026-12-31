// Colores, radios y espacios sin dependencias de React Native: los usa también la web (`apps/web`).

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
  // Botón blanco sobre una foto ("Añadir" del Plan del viaje, boceto TimelineFoto).
  whiteOnPhoto: "rgba(255,255,255,.95)",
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
  // Estrellas de las reseñas (bocetos Valorar y Resenas): la llena y el contorno de la vacía.
  star: "#D9A31F",
  starEmpty: "#B7C4BF",
} as const;

// `input` es el campo de texto (12), `hero` la cabecera de Entrar (28), `pill` los botones (24)
// y `chip` las acciones compactas (20).
export const radius = { input: 12, hero: 28, sm: 14, md: 16, lg: 18, chip: 20, pill: 24 } as const;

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
