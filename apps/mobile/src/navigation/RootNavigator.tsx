import { Stack } from "expo-router";

/**
 * Navegador raíz de la app: lo pinta `app/_layout.tsx` dentro de las puertas y los proveedores.
 * Es una pila con las pestañas como base: abrir un viaje, Ajustes o el acceso se apila encima, y
 * «volver» regresa a la pantalla desde la que se abrió. Con un `Slot` esas rutas sustituían a las
 * pestañas y «volver» caía en el historial interno de las pestañas (el viaje abierto desde Mis
 * viajes volvía a Perfil).
 */
export function RootNavigator() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Hoja sobre la tarjeta de la parada: la presentación se declara aquí, antes de montarla. */}
      <Stack.Screen
        name="planes/[planId]/a-mi-dia"
        options={{ presentation: "transparentModal", animation: "fade" }}
      />
    </Stack>
  );
}
