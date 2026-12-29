import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../src/features/identidad";
import { PlanStatusScreen } from "../../src/features/planes";

// Privada: uno de mis planes (rechazado, o su estado, ocultar y versión nueva).
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <PlanStatusScreen key={planId} planId={planId} />
    </SessionGuard>
  );
}
