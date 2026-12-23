import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "../identidad";

/**
 * Olvida los viajes, las búsquedas y los datos de grupo (viajeros con sus contactos, enlaces de
 * invitación) guardados en memoria cuando cambia la persona de la sesión (otra cuenta) o esta se
 * cierra, también al borrar la cuenta. No pinta nada: va dentro del `QueryClientProvider` y del
 * `SessionProvider`.
 */
export function TripsCacheReset() {
  const queryClient = useQueryClient();
  const { status, session } = useSession();
  const userId = session?.user.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (status === "loading") return;
    if (previous.current !== undefined && previous.current !== userId) {
      queryClient.removeQueries({ queryKey: ["viajes"] });
      queryClient.removeQueries({ queryKey: ["lugares"] });
      queryClient.removeQueries({ queryKey: ["grupo"] });
    }
    previous.current = userId;
  }, [status, userId, queryClient]);
  return null;
}
