import type { ReactNode } from "react";
import { GoogleTermsScreen } from "./GoogleTermsScreen";
import { useGoogleTermsPending } from "./googleTermsGate";
import { useSession } from "./useSession";

/**
 * En la raíz: con sesión y términos pendientes (también tras reiniciar la app) se muestra la
 * aceptación en lugar de cualquier ruta, pestañas incluidas.
 */
export function GoogleTermsGate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pending = useGoogleTermsPending();
  if (status === "signedIn" && pending) return <GoogleTermsScreen />;
  return <>{children}</>;
}
