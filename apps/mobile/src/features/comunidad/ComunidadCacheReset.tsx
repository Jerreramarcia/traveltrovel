import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "../identidad";
import { COMUNIDAD_ROOT } from "./hooks";

/**
 * Olvida lo de comunidad en memoria (reseñas con lo mío, creadores ocultos, páginas de creador,
 * listas públicas y la bandeja) cuando cambia la persona de la sesión (otra cuenta) o esta se
 * cierra. No pinta nada: va dentro del `QueryClientProvider` y del `SessionProvider`.
 */
export function ComunidadCacheReset() {
  const queryClient = useQueryClient();
  const { status, session } = useSession();
  const userId = session?.user.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (status === "loading") return;
    if (previous.current !== undefined && previous.current !== userId) {
      queryClient.removeQueries({ queryKey: [COMUNIDAD_ROOT] });
    }
    previous.current = userId;
  }, [status, userId, queryClient]);
  return null;
}
