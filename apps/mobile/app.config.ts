import type { ExpoConfig } from "expo/config";
import { APP_NAME } from "./src/config.ts";

// Mismo color que `colors.background` de @app/ui (aquí no se puede importar React Native).
const BACKGROUND = "#F3F5F4";

// EAS liga el proyecto a owner+slug: renombrar la app no debe cambiarlo.
// Es también el scheme de los enlaces profundos.
const SLUG = "traveltrovel";

// Identificador de paquete (Android) y de bundle (iOS). Es deliberadamente independiente
// de APP_NAME: no cambia si cambia el nombre visible, y no se puede cambiar tras publicar.
const APP_IDENTIFIER = "com.jerreramarcia.viajes";

// Proyecto de EAS @jerreramarcias-team/traveltrovel (no es un secreto).
const EAS_PROJECT_ID = "508ae7ee-b531-4d5e-be81-dfa7feecf2eb";

const config: ExpoConfig = {
  name: APP_NAME,
  slug: SLUG,
  owner: "jerreramarcias-team",
  version: "0.1.0",
  // EAS Update (más adelante) solo sirve actualizaciones a builds de la misma versión.
  runtimeVersion: { policy: "appVersion" },
  extra: { eas: { projectId: EAS_PROJECT_ID } },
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
    // Las reservas privadas, sus ficheros y la caché sin conexión no van a las copias de Google.
    allowBackup: false,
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
    "expo-web-browser",
    // Fotos de los planes y del álbum (con caché que se vacía al cerrar sesión) y vídeo de los planes.
    "expo-image",
    "expo-video",
    // Permisos de la cámara (escanear tickets) y de las fotos (tickets, ficheros de las reservas y
    // el álbum del viaje).
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Usamos la cámara para escanear los tickets de tus gastos y hacer las fotos de los recuerdos de tus viajes.",
        photosPermission:
          "Usamos tus fotos y vídeos para leer los tickets de tus gastos, añadir billetes y códigos a tus reservas, subir las fotos y vídeos de tus viajes al álbum del grupo y publicar los planes que compartas.",
        microphonePermission: false,
      },
    ],
    // Guardar en el carrete: solo se escribe, la galería no se lee (para elegir ya está el selector,
    // y el texto de leer las fotos lo pone `expo-image-picker`).
    [
      "expo-media-library",
      {
        savePhotosPermission:
          "TravelTrovel guarda en tu galería las fotos que haces y las que eliges guardar.",
        granularPermissions: [],
      },
    ],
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
