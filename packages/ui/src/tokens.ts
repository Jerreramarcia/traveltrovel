export const colors = {
  background: "#F3F5F4",
  text: "#10231F",
  accent: "#0B6E5F",
  accentLight: "#DCEFEA",
  border: "#DDE4E1",
  textSecondary: "#52625E",
} as const;

// Family names as registered by @expo-google-fonts/inter and
// @expo-google-fonts/space-grotesk (loaded in the app, not here).
export const fonts = {
  body: "Inter",
  heading: "SpaceGrotesk",
} as const;

export const radius = { sm: 14, md: 16, lg: 18 } as const;

export const controlHeight = { min: 44, default: 48 } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
