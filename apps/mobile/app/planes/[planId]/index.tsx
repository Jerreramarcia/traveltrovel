import { useLocalSearchParams } from "expo-router";
import { useToggleSavedPlan } from "../../../src/features/guardados";
import { PlanScreen } from "../../../src/features/planes";

// Pública: leer un plan no necesita cuenta. Guardarlo es de `guardados`, y se le pasa desde aquí.
export default function Route() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { mutateAsync } = useToggleSavedPlan(planId);
  return <PlanScreen planId={planId} onSetSaved={mutateAsync} />;
}
