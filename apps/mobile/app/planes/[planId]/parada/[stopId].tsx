import { useLocalSearchParams } from "expo-router";
import { PlanStopCardScreen } from "../../../../src/features/planes";

// Pública: la tarjeta de una parada del plan.
export default function Route() {
  const { planId, stopId } = useLocalSearchParams<{ planId: string; stopId: string }>();
  return <PlanStopCardScreen planId={planId} stopId={stopId} />;
}
