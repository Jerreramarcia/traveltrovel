import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { useSession } from "./useSession";

/**
 * Layout de `(auth)`. Con sesión, las pantallas de acceso llevan a las pestañas: `dismissTo`
 * quita el acceso de la pila (un `Redirect` dejaba dos navegadores de pestañas en la raíz).
 */
export function AuthLayout() {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "signedIn") router.dismissTo("/descubrir");
  }, [status, router]);
  // Mientras se retira la pantalla no se pinta el formulario.
  if (status === "loading" || status === "signedIn") return null;
  return <Stack screenOptions={{ headerShown: false }} />;
}
