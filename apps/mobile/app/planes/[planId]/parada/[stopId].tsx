import { useLocalSearchParams } from "expo-router";
import { StopNoticeAction } from "../../../../src/features/comunidad";
import { useSaveStop } from "../../../../src/features/guardados";
import { PlanStopCardScreen } from "../../../../src/features/planes";

// Pública: la tarjeta de una parada del plan. Con `anadir` (al volver de entrar) abre encima
// «Añadir a mi día». «Avisar de un cambio» es de `comunidad`: se le pasa desde aquí.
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
      notice={(stopName) => (
        <StopNoticeAction planId={planId} stopId={stopId} stopName={stopName} />
      )}
    />
  );
}
