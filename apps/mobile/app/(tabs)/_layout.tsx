import { colors, TabBar } from "@app/ui";
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

// Icono de cada pestaña, por nombre de ruta.
const icons = {
  descubrir: "compass",
  guardados: "bookmark",
  "mis-viajes": "suitcase",
  perfil: "user",
} as const;

// El orden de las pestañas sale de los bocetos.
export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      tabBar={({ state, descriptors, emitter, navigateToTab, insets }) => (
        <TabBar
          state={state}
          descriptors={descriptors}
          emitter={emitter}
          navigateToTab={navigateToTab}
          icons={icons}
          bottomInset={insets.bottom}
        />
      )}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
    >
      <Tabs.Screen name="descubrir" options={{ title: t("tabs.discover") }} />
      <Tabs.Screen name="guardados" options={{ title: t("tabs.saved") }} />
      <Tabs.Screen name="mis-viajes" options={{ title: t("tabs.trips") }} />
      <Tabs.Screen name="perfil" options={{ title: t("tabs.profile") }} />
    </Tabs>
  );
}
