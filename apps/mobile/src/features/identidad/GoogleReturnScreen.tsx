import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";

// Ruta a la que vuelve Google (`auth/google`). Quien lee el verificador es `useGoogleSignIn`,
// con la URL que devuelve el navegador de autenticación; esta pantalla solo evita una ruta
// sin destino si el sistema también la abre como enlace profundo.
WebBrowser.maybeCompleteAuthSession();

export function GoogleReturnScreen() {
  return <Redirect href="/entrar" />;
}
