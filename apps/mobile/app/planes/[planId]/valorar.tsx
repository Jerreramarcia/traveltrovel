import { useLocalSearchParams } from "expo-router";
import { RateScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: escribir (o, con `resena`, editar) mi reseña del plan. Sin sesión vuelve a las reseñas,
// que piden la cuenta al intentarlo.
export default function Route() {
  const { planId, resena } = useLocalSearchParams<{ planId: string; resena?: string }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}/resenas`}>
      <RateScreen planId={planId} reviewId={resena} />
    </SessionGuard>
  );
}
