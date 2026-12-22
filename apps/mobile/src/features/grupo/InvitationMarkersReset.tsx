import { useEffect, useRef } from "react";
import { setPostLoginTarget, useSession } from "../identidad";
import { setPendingJoin } from "./pendingJoin";

/**
 * Olvida la unión pendiente y el destino de después del acceso cuando se cierra la sesión o
 * cambia la cuenta: nunca pasan a una sesión posterior (otra cuenta no se une sola a esa
 * invitación). Entrar desde sin sesión no los borra: es justo cuando se usan. No pinta nada.
 */
export function InvitationMarkersReset() {
  const { status, session } = useSession();
  const userId = session?.user.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (status === "loading") return;
    if (previous.current !== undefined && previous.current !== userId) {
      setPendingJoin(null);
      setPostLoginTarget(null);
    }
    previous.current = userId;
  }, [status, userId]);
  return null;
}
