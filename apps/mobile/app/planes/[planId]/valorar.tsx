import { useLocalSearchParams } from "expo-router";
import { RateScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: escribir (o, con `resena`, editar) mi reseña del plan. Con `viaje` (desde «¿Qué tal
// fue?»), con ese viaje si vale. Sin sesión vuelve a las reseñas, que piden la cuenta al intentarlo.
export default function Route() {
  const { planId, resena, viaje } = useLocalSearchParams<{
    planId: string;
    resena?: string;
    viaje?: string;
  }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}/resenas`}>
      <RateScreen planId={planId} reviewId={resena} tripId={viaje} />
    </SessionGuard>
  );
}
