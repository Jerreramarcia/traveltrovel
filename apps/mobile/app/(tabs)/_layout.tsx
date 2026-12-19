import { colors, fonts } from "@app/ui";
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

// El orden de las pestañas sale de los bocetos.
export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Sin iconos hasta que lleguen los del diseño (evita el icono por defecto).
        tabBarIcon: () => null,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        tabBarLabelStyle: { fontFamily: fonts.body },
      }}
    >
      <Tabs.Screen name="descubrir" options={{ title: t("tabs.discover") }} />
      <Tabs.Screen name="guardados" options={{ title: t("tabs.saved") }} />
      <Tabs.Screen name="mis-viajes" options={{ title: t("tabs.trips") }} />
      <Tabs.Screen name="perfil" options={{ title: t("tabs.profile") }} />
    </Tabs>
  );
}
