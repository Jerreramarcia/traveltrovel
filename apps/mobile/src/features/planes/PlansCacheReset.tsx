import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "../identidad";
import { REVIEWER_ROOT } from "./review/hooks";

/**
 * Olvida los planes guardados en memoria cuando cambia la persona de la sesión (otra cuenta) o esta
 * se cierra (con sesión la API añade `saved`). No pinta nada: va dentro del `QueryClientProvider`
 * y del `SessionProvider`.
 */
export function PlansCacheReset() {
  const queryClient = useQueryClient();
  const { status, session } = useSession();
  const userId = session?.user.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (status === "loading") return;
    if (previous.current !== undefined && previous.current !== userId) {
      queryClient.removeQueries({ queryKey: ["planes"] });
      queryClient.removeQueries({ queryKey: [REVIEWER_ROOT] });
    }
    previous.current = userId;
  }, [status, userId, queryClient]);
  return null;
}
