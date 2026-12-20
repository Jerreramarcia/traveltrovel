import { useState, type ReactNode } from "react";
import { useSession } from "../identidad";
import { OnboardingScreen } from "./OnboardingScreen";
import { useProfile } from "./useProfile";

/**
 * En la raíz, dentro de la puerta de términos de Google (los términos van siempre primero):
 * con sesión y `onboardingCompleted` en false se muestran los primeros pasos en lugar de
 * cualquier ruta. Si no se puede leer el perfil no se retiene a nadie.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const { status, session } = useSession();
  const profile = useProfile();
  // Quien ya los cerró (aunque el guardado fallara) no los ve de nuevo hasta el próximo arranque.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const userId = session?.user.id;
  if (
    status === "signedIn" &&
    userId !== undefined &&
    dismissedFor !== userId &&
    profile.data?.onboardingCompleted === false
  ) {
    return (
      <OnboardingScreen
        onDone={() => {
          setDismissedFor(userId);
        }}
      />
    );
  }
  return <>{children}</>;
}
