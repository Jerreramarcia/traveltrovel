import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { FixPlanScreen } from "../../../src/features/planes";

// Privada: corregir un plan rechazado.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <FixPlanScreen key={planId} planId={planId} />
    </SessionGuard>
  );
}
