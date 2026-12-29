import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { UsePlanScreen } from "../../../src/features/planes";

// Privada: usar el plan en un viaje. Sin sesión vuelve a la ficha del plan, que pide la cuenta al
// intentarlo.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}`}>
      <UsePlanScreen planId={planId} />
    </SessionGuard>
  );
}
