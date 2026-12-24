import { colors, TabBar, tabBarClearance, TabBarClearanceProvider } from "@app/ui";
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GuestBar, useIsGuest } from "../../src/features/planes";

// Icono de cada pestaña, por nombre de ruta.
const icons = {
  descubrir: "compass",
  guardados: "bookmark",
  "mis-viajes": "suitcase",
  perfil: "user",
} as const;

// El orden de las pestañas sale de los bocetos. Sin cuenta la barra solo tiene Descubrir y «Entrar»
// (las demás pestañas piden cuenta).
export default function TabsLayout() {
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const guest = useIsGuest();
  return (
    // La barra flota sobre el contenido: las pantallas leen cuánto hueco dejarle abajo.
    <TabBarClearanceProvider value={tabBarClearance(bottom)}>
      <Tabs
        tabBar={({ state, descriptors, emitter, navigateToTab, insets }) =>
          guest ? (
            <GuestBar
              selected={state.routes[state.index]?.name === "descubrir"}
              bottomInset={insets.bottom}
            />
          ) : (
            <TabBar
              state={state}
              descriptors={descriptors}
              emitter={emitter}
              navigateToTab={navigateToTab}
              icons={icons}
              bottomInset={insets.bottom}
            />
          )
        }
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
      >
        <Tabs.Screen name="descubrir" options={{ title: t("tabs.discover") }} />
        <Tabs.Screen name="guardados" options={{ title: t("tabs.saved") }} />
        <Tabs.Screen name="mis-viajes" options={{ title: t("tabs.trips") }} />
        <Tabs.Screen name="perfil" options={{ title: t("tabs.profile") }} />
      </Tabs>
    </TabBarClearanceProvider>
  );
}
