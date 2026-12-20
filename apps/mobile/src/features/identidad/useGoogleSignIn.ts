import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { redeemGoogle, startGoogle } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { beginGoogleTerms } from "./googleTermsGate";
import { useSession } from "./useSession";

// Recomendado por Expo: cierra la sesión del navegador al volver a la app.
WebBrowser.maybeCompleteAuthSession();

const VERIFIER_PARAM = "neon_auth_session_verifier";

/**
 * Entrar con Google. El `challenge` y el verificador viven solo en variables de esta función:
 * ni se guardan, ni se registran, ni van a Sentry.
 */
export function useGoogleSignIn() {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);

  const start = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const returnTo = Linking.createURL("auth/google");
      const started = await startGoogle(returnTo);
      if (!started.ok) {
        setErrorKey(authErrorKey(started));
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(started.data.url, returnTo);
      // Cerrar el navegador no es un error.
      if (result.type !== "success") return;

      const verifier = Linking.parse(result.url).queryParams?.[VERIFIER_PARAM];
      if (typeof verifier !== "string" || verifier === "") {
        setErrorKey("auth.errors.generic");
        return;
      }
      const redeemed = await redeemGoogle({ verifier, challenge: started.data.challenge });
      if (!redeemed.ok) {
        setErrorKey(authErrorKey(redeemed));
        return;
      }
      // Una persona nueva debe aceptar los términos antes de pasar (ver `GoogleTermsGate`).
      if (redeemed.data.isNewUser) await beginGoogleTerms();
      await session.signIn(redeemed.data);
    } catch {
      setErrorKey("auth.errors.generic");
    } finally {
      setBusy(false);
    }
  }, [busy, session]);

  return { busy, errorKey, start };
}
