import { colors, TabBar, tabBarClearance, TabBarClearanceProvider } from "@app/ui";
import { Tabs, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TripTabIdProvider } from "../../../../src/navigation/tripTabId";

// Icono de cada pestaña, por nombre de ruta (Plan es `index`). El orden y los iconos salen de la
// barra inferior de los bocetos Timeline, Hoy, Cartera y Gastos.
const icons = {
  index: "list",
  hoy: "clock",
  cartera: "ticket",
  gastos: "wallet",
} as const;

// Barra propia del viaje: sustituye a la principal, que vive en `(tabs)`, fuera de `viajes`.
export default function TripTabsLayout() {
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  // Las pestañas reciben el `tripId` de aquí: ver `useTripTabId`.
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    // La barra va pegada abajo, sobre el contenido (boceto TimelineFoto): las pantallas leen cuánto
    // hueco dejarle abajo.
    <TripTabIdProvider tripId={tripId}>
      <TabBarClearanceProvider value={tabBarClearance(bottom, "docked")}>
        <Tabs
          // «Atrás» desde cualquier pestaña sale del viaje: las pestañas no guardan historial.
          backBehavior="none"
          tabBar={({ state, descriptors, emitter, navigateToTab, insets }) => (
            <TabBar
              state={state}
              descriptors={descriptors}
              emitter={emitter}
              navigateToTab={navigateToTab}
              icons={icons}
              bottomInset={insets.bottom}
              showLabels
              variant="docked"
            />
          )}
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
        >
          <Tabs.Screen name="index" options={{ title: t("viajes.tabs.plan") }} />
          <Tabs.Screen name="hoy" options={{ title: t("viajes.tabs.today") }} />
          <Tabs.Screen name="cartera" options={{ title: t("viajes.tabs.wallet") }} />
          <Tabs.Screen name="gastos" options={{ title: t("viajes.tabs.expenses") }} />
        </Tabs>
      </TabBarClearanceProvider>
    </TripTabIdProvider>
  );
}
