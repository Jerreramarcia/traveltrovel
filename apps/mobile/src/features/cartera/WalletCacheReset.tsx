import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "../identidad";

/**
 * Olvida las reservas guardadas en memoria (con sus localizadores y códigos, también las privadas)
 * cuando cambia la persona de la sesión (otra cuenta) o esta se cierra, también al borrar la
 * cuenta. No pinta nada: va dentro del `QueryClientProvider` y del `SessionProvider`.
 */
export function WalletCacheReset() {
  const queryClient = useQueryClient();
  const { status, session } = useSession();
  const userId = session?.user.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (status === "loading") return;
    if (previous.current !== undefined && previous.current !== userId) {
      queryClient.removeQueries({ queryKey: ["cartera"] });
    }
    previous.current = userId;
  }, [status, userId, queryClient]);
  return null;
}
