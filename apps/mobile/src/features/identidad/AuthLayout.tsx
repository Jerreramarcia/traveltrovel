import { Redirect, Stack } from "expo-router";
import { useSession } from "./useSession";

/** Layout de `(auth)`. Con sesión, las pantallas de acceso llevan a las pestañas. */
export function AuthLayout() {
  const { status } = useSession();
  if (status === "loading") return null;
  if (status === "signedIn") return <Redirect href="/descubrir" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
