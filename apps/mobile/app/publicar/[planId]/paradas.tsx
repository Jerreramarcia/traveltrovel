import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { StopsScreen } from "../../../src/features/planes";

// Privada: publicar, paso 3 (paradas y consejos).
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <StopsScreen planId={planId} />
    </SessionGuard>
  );
}
