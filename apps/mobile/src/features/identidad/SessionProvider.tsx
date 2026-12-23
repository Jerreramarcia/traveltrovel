import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiBaseUrl, revokeSession } from "../../lib/api";
import { sessionStore, subscribeSession, termsMarker, type StoredSession } from "../../lib/session";
import { hydrateGoogleTerms } from "./googleTermsGate";
import { SessionContext, type SessionState } from "./useSession";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<SessionState, "status" | "session">>({
    status: "loading",
    session: null,
  });

  useEffect(() => {
    let active = true;
    // Primero se escucha y luego se lee: un cambio durante la lectura no se pierde.
    const unsubscribe = subscribeSession((session) => {
      // Sin sesión no hay términos pendientes (cierre, renovación fallida…).
      if (session === null) hydrateGoogleTerms(false);
      if (active) setState(toState(session));
    });
    void Promise.all([sessionStore.load(), termsMarker.load()]).then(([session, pendingTerms]) => {
      // Antes de salir de `loading`, para que no se vean las pestañas ni un instante.
      if (active && session !== null && pendingTerms) hydrateGoogleTerms(true);
      // Si ya llegó un evento (status != loading), manda ese.
      if (active) setState((prev) => (prev.status === "loading" ? toState(session) : prev));
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (session: StoredSession) => {
    await sessionStore.save(session);
  }, []);

  const signOut = useCallback(async () => {
    const session = await sessionStore.load();
    // Cierre a propósito: la app borra del móvil lo guardado de la cuenta.
    await sessionStore.clear("signOut");
    if (session !== null) void revokeSession(apiBaseUrl(), session);
  }, []);

  const value = useMemo(() => ({ ...state, signIn, signOut }), [state, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function toState(session: StoredSession | null): Pick<SessionState, "status" | "session"> {
  return session === null
    ? { status: "signedOut", session: null }
    : { status: "signedIn", session };
}
