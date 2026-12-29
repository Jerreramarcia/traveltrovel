import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../src/features/identidad";
import { ReviewPlanScreen } from "../../src/features/planes";

// Privada: un plan enviado, para aprobarlo o rechazarlo.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <ReviewPlanScreen planId={planId} />
    </SessionGuard>
  );
}
