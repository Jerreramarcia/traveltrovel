import { useLocalSearchParams } from "expo-router";
import { useSaveStop } from "../../../../src/features/guardados";
import { PlanStopCardScreen } from "../../../../src/features/planes";

// Pública: la tarjeta de una parada del plan. Con `anadir` (al volver de entrar) abre encima
// «Añadir a mi día».
export default function Route() {
  const { planId, stopId, anadir } = useLocalSearchParams<{
    planId: string;
    stopId: string;
    anadir?: string;
  }>();
  const { mutateAsync } = useSaveStop(planId, stopId);
  return (
    <PlanStopCardScreen
      planId={planId}
      stopId={stopId}
      addToDay={anadir === "1"}
      onSaveStop={mutateAsync}
    />
  );
}
