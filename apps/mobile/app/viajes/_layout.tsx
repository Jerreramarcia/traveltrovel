import { Stack } from "expo-router";

export default function TripsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* La cola de subidas es una hoja sobre la pantalla del viaje; dibuja su propia asa. */}
      <Stack.Screen
        name="[tripId]/subidas"
        options={{ presentation: "formSheet", sheetAllowedDetents: [0.92] }}
      />
      {/* «Añadir»: hoja baja sobre la pestaña desde la que se abre. */}
      <Stack.Screen
        name="[tripId]/anadir"
        options={{ presentation: "formSheet", sheetAllowedDetents: "fitToContents" }}
      />
    </Stack>
  );
}
