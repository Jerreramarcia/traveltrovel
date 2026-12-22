import { useRouter, type Href } from "expo-router";

/**
 * Acción del círculo «volver». Sin historial (recarga en web, enlace profundo) `router.back()`
 * no haría nada: se va a `fallback`.
 */
export function useGoBack(fallback: Href) {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback);
  };
}
