import "../src/lib/i18n";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { colors, spacing, Text } from "@app/ui";
import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useFonts } from "expo-font";
import { SplashScreen } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { AppState, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { appConfig } from "../src/config";
import { WalletCacheReset } from "../src/features/cartera";
import { ComunidadCacheReset } from "../src/features/comunidad";
import { InvitationMarkersReset } from "../src/features/grupo";
import { GoogleTermsGate, SessionProvider } from "../src/features/identidad";
import { GuardadosCacheReset } from "../src/features/guardados";
import {
  PhotosCacheReset,
  seedUploads,
  setPickedPhotos,
  UploadsSync,
} from "../src/features/medios";
import { NotificationsCacheReset } from "../src/features/notificaciones";
import { OnboardingGate } from "../src/features/perfil";
import { PlansCacheReset } from "../src/features/planes";
import { ExpensesCacheReset, ExpensesOutboxSync } from "../src/features/gastos";
import { createQueryClient, TripsCacheReset } from "../src/features/viajes";
import { forceOffline, OfflineProvider } from "../src/features/sinconexion";
import { ApiStatusBanner, UpdateGate } from "../src/features/sistema";
import { offlineSources } from "../src/navigation/offlineSources";
import { restoreLanguage } from "../src/lib/language";
import { ToastProvider } from "../src/lib/toast";
import { RootNavigator } from "../src/navigation/RootNavigator";
import { initSentry } from "../src/lib/sentry";

void SplashScreen.preventAutoHideAsync();

if (appConfig.ok) initSentry(appConfig.value);

// Modo maqueta (solo desarrollo web): precarga la sesión de ejemplo antes de que se cargue la
// sesión, salvo con `?sesion=no`. El `require` dentro del `if` lo elimina Metro en producción.
if (process.env.EXPO_PUBLIC_MAQUETA === "1") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const seed = require("../src/maqueta/seed") as typeof import("../src/maqueta/seed");
  seed.seedMaqueta();
  // «Elegir fotos» con fotos de ejemplo: en web no hay galería.
  const picked = seed.maquetaPickedPhotos();
  if (picked !== null) setPickedPhotos(picked.tripId, picked.assets);
  // La hoja de subidas con una cola de ejemplo (boceto ColaSubidas).
  const queue = seed.maquetaUploads();
  if (queue !== null) seedUploads(queue.profileId, queue.state);
  // `?red=no`: el estado sin conexión (boceto SinConexion) con los datos de la maqueta.
  if (seed.maquetaOptions().sinRed) forceOffline();
}

const queryClient = createQueryClient();

// Al volver de segundo plano la app cuenta como "con foco" y se refrescan las consultas caducadas.
focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (state) => {
    handleFocus(state === "active");
  });
  return () => {
    subscription.remove();
  };
});

// Sin versión conocida, '' no es una versión válida e isVersionBelow no bloquea.
const currentVersion = Constants.expoConfig?.version ?? "";

export default function RootLayout() {
  // Las claves son los nombres de familia de `fonts` en @app/ui: cada peso es su propia familia.
  const [fontsLoaded, fontError] = useFonts({
    Inter: Inter_400Regular,
    "Inter-Medium": Inter_500Medium,
    "Inter-SemiBold": Inter_600SemiBold,
    "Inter-Bold": Inter_700Bold,
    SpaceGrotesk: SpaceGrotesk_700Bold,
  });
  const fontsReady = fontsLoaded || fontError !== null;

  // Vuelve a poner el idioma elegido en el arranque anterior.
  useEffect(() => {
    void restoreLanguage();
  }, []);

  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync();
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={styles.gesture}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <SafeAreaView style={styles.root} edges={["top"]}>
          {appConfig.ok ? (
            <>
              <ApiStatusBanner environment={appConfig.value.environment} />
              <UpdateGate currentVersion={currentVersion}>
                <ToastProvider>
                  <SessionProvider>
                    <TripsCacheReset />
                    <ExpensesCacheReset />
                    <WalletCacheReset />
                    <PhotosCacheReset />
                    <NotificationsCacheReset />
                    <PlansCacheReset />
                    <GuardadosCacheReset />
                    <ComunidadCacheReset />
                    <InvitationMarkersReset />
                    <OfflineProvider sources={offlineSources}>
                      <ExpensesOutboxSync />
                      <UploadsSync />
                      <GoogleTermsGate>
                        <OnboardingGate>
                          <RootNavigator />
                        </OnboardingGate>
                      </GoogleTermsGate>
                    </OfflineProvider>
                  </SessionProvider>
                </ToastProvider>
              </UpdateGate>
            </>
          ) : (
            <ConfigError variables={appConfig.error} />
          )}
        </SafeAreaView>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function ConfigError({ variables }: { variables: string[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.configError}>
      <Text variant="heading">{t("config.title")}</Text>
      <Text>{t("config.body", { variables: variables.join(", ") })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gesture: { flex: 1 },
  root: { flex: 1, backgroundColor: colors.background },
  configError: { flex: 1, justifyContent: "center", gap: spacing.md, padding: spacing.xl },
});
