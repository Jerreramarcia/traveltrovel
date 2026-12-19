import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiBaseUrl, revokeSession } from "../../lib/api";
import { sessionStore, subscribeSession, type StoredSession } from "../../lib/session";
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
      if (active) setState(toState(session));
    });
    void sessionStore.load().then((session) => {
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
    await sessionStore.clear();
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
