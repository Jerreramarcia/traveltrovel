import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef } from "react";

// Ruta a la que vuelve Google (`auth/google`). Quien lee el verificador es `useGoogleSignIn`,
// con la URL que devuelve el navegador de autenticación; esta pantalla solo evita una ruta
// sin destino si el sistema también la abre como enlace profundo.
WebBrowser.maybeCompleteAuthSession();

/**
 * `dismissTo` vuelve al acceso que ya está en la pila (un `Redirect` apilaba otro `(auth)`), como
 * hace `AuthLayout`. Mientras se retira no se pinta nada.
 */
export function GoogleReturnScreen() {
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    router.dismissTo("/entrar");
  }, [router]);
  return null;
}
