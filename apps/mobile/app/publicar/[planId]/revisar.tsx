import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { ReviewScreen } from "../../../src/features/planes";

// Privada: publicar, paso 4 (revisar y publicar).
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <ReviewScreen planId={planId} />
    </SessionGuard>
  );
}
