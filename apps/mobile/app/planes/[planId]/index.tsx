import { useLocalSearchParams } from "expo-router";
import { PlanScreen } from "../../../src/features/planes";

// Pública: leer un plan no necesita cuenta.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  return <PlanScreen planId={planId} />;
}
