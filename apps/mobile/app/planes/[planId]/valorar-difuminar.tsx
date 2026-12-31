import { Stack, useLocalSearchParams } from "expo-router";
import { RateBlurScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: difuminar una foto de la reseña que se escribe en Valorar (`foto` es su id en Valorar;
// `resena`, la que se edita, para volver a ella).
export default function Route() {
  const { planId, foto, resena } = useLocalSearchParams<{
    planId: string;
    foto: string;
    resena?: string;
  }>();
  return (
    <SessionGuard redirectTo={`/planes/${planId}/resenas`}>
      {/* El gesto de volver se comería los arrastres que empiezan en el borde. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <RateBlurScreen planId={planId} photoKey={foto} reviewId={resena} />
    </SessionGuard>
  );
}
