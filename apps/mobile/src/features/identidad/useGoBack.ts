import { useRouter } from "expo-router";

/**
 * Acción del círculo «volver». Sin historial (recarga en web, enlace profundo) `router.back()`
 * no haría nada: se va a `fallback`.
 */
export function useGoBack(fallback: "/entrar" | "/") {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback);
  };
}
