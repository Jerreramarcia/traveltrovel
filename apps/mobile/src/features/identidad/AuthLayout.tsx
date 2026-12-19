import { Redirect, Stack } from "expo-router";
import { GoogleTermsScreen } from "./GoogleTermsScreen";
import { useGoogleTermsPending } from "./googleTermsGate";
import { useSession } from "./useSession";

/**
 * Layout de `(auth)`. Con sesión, las pantallas de acceso llevan a las pestañas, salvo si una
 * persona nueva de Google aún tiene que aceptar los términos.
 */
export function AuthLayout() {
  const { status } = useSession();
  const termsPending = useGoogleTermsPending();
  if (status === "loading") return null;
  if (status === "signedIn" && termsPending) return <GoogleTermsScreen />;
  if (status === "signedIn") return <Redirect href="/descubrir" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
