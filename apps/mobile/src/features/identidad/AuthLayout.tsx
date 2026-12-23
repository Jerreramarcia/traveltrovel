import { Stack, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useAccessGatesPassed } from "./accessGates";
import { takePostLoginTarget } from "./postLoginTarget";
import { useSession } from "./useSession";

/**
 * Layout de `(auth)`. Con sesión, las pantallas de acceso llevan al destino guardado (la
 * invitación desde la que se vino) o, si no hay, a las pestañas: `dismissTo` quita el acceso de
 * la pila (un `Redirect` dejaba dos navegadores de pestañas en la raíz).
 */
export function AuthLayout() {
  const { status } = useSession();
  const router = useRouter();
  // Mientras una puerta de la raíz (primeros pasos, términos) aún puede quitar el navegador, no
  // se navega ni se consume el destino: se perdería.
  const gatesPassed = useAccessGatesPassed();
  // El destino se consume al leerlo: se navega una sola vez por cada entrada.
  const sent = useRef(false);
  useEffect(() => {
    if (status !== "signedIn") {
      sent.current = false;
      return;
    }
    if (sent.current || !gatesPassed) return;
    sent.current = true;
    router.dismissTo(takePostLoginTarget() ?? "/descubrir");
  }, [status, gatesPassed, router]);
  // Mientras se retira la pantalla no se pinta el formulario.
  if (status === "loading" || status === "signedIn") return null;
  return <Stack screenOptions={{ headerShown: false }} />;
}
