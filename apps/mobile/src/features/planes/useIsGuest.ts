import { useOptionalSession } from "../identidad";

/**
 * `true` si se está explorando sin cuenta (no mientras se lee la sesión guardada). Fuera de un
 * `SessionProvider` no hay nadie que explorar: `false`.
 */
export function useIsGuest(): boolean {
  return useOptionalSession()?.status === "signedOut";
}
