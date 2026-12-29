import { Redirect, useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { AddToMyDaySheet } from "../../../src/features/planes";

// Privada: hoja «Añadir a mi día» sobre la tarjeta de la parada `parada` (modal transparente,
// declarada en RootNavigator).
export default function Route() {
  const { planId, parada } = useLocalSearchParams<{ planId: string; parada?: string }>();
  if (parada === undefined) return <Redirect href={`/planes/${planId}`} />;
  return (
    <SessionGuard redirectTo={`/planes/${planId}/parada/${parada}`}>
      <AddToMyDaySheet planId={planId} stopId={parada} />
    </SessionGuard>
  );
}
