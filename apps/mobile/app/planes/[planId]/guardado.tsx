import { useLocalSearchParams } from "expo-router";
import { PlanSavedScreen } from "../../../src/features/guardados";
import { SessionGuard } from "../../../src/features/identidad";

// Solo para volver de crear una cuenta (con ella, guardar no cambia de pantalla).
// Privada: guarda el plan (o, con `parada`, esa parada como lugar) y lo dice. Sin sesión vuelve a la
// ficha del plan, que pide la cuenta (`necesitas-cuenta`) al intentar guardar.
export default function Route() {
  const { planId, parada } = useLocalSearchParams<{ planId: string; parada?: string }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}`}>
      <PlanSavedScreen planId={planId} stopId={parada} />
    </SessionGuard>
  );
}
