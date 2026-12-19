import { createContext, useContext } from "react";
import type { StoredSession } from "../../lib/session";

export type SessionState = {
  status: "loading" | "signedOut" | "signedIn";
  session: StoredSession | null;
  signIn(session: StoredSession): Promise<void>;
  /** Limpia la sesión al momento; avisa a la API sin bloquear. */
  signOut(): Promise<void>;
};

export const SessionContext = createContext<SessionState | null>(null);

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (value === null) throw new Error("useSession necesita un <SessionProvider>");
  return value;
}
