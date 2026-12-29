import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { SentScreen } from "../../../src/features/planes";

// Privada: el plan ya está enviado a revisión.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <SentScreen planId={planId} />
    </SessionGuard>
  );
}
