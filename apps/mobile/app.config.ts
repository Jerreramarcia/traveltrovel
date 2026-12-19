import type { ExpoConfig } from "expo/config";
import { APP_NAME } from "./src/config.ts";

// Mismo color que `colors.background` de @app/ui (aquí no se puede importar React Native).
const BACKGROUND = "#F3F5F4";

// slug y scheme salen del nombre: en minúsculas y sin espacios.
const SLUG = APP_NAME.toLowerCase().replace(/\s+/g, "");

// Identificador de paquete (Android) y de bundle (iOS). Es deliberadamente independiente
// de APP_NAME: no cambia si cambia el nombre visible, y no se puede cambiar tras publicar.
const APP_IDENTIFIER = "com.jerreramarcia.viajes";

const config: ExpoConfig = {
  name: APP_NAME,
  slug: SLUG,
  owner: "jerreramarcias-team",
  version: "0.1.0",
  // EAS Update (más adelante) solo sirve actualizaciones a builds de la misma versión.
  runtimeVersion: { policy: "appVersion" },
  scheme: SLUG,
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: APP_IDENTIFIER,
    supportsTablet: false,
  },
  android: {
    package: APP_IDENTIFIER,
    adaptiveIcon: {
      backgroundColor: BACKGROUND,
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "expo-router",
    "expo-font",
    [
      "expo-splash-screen",
      {
        backgroundColor: BACKGROUND,
        image: "./assets/images/splash-icon.png",
        imageWidth: 76,
      },
    ],
  ],
};

export default config;
