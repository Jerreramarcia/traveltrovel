import { Stack, useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { AddToMyDaySheet, UsePlanScreen } from "../../../src/features/planes";

// Privada: usar el plan en un viaje o, con `parada`, añadir esa parada a un día (hoja sobre la
// tarjeta de la parada). Sin sesión vuelve a la ficha del plan, que pide la cuenta al intentarlo.
export default function Route() {
  const { planId, parada } = useLocalSearchParams<{ planId: string; parada?: string }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}`}>
      {parada === undefined ? (
        <UsePlanScreen planId={planId} />
      ) : (
        <>
          <Stack.Screen options={{ presentation: "transparentModal", animation: "fade" }} />
          <AddToMyDaySheet planId={planId} stopId={parada} />
        </>
      )}
    </SessionGuard>
  );
}
