import { Stack, useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../../src/features/identidad";
import { PlanBlurScreen } from "../../../../src/features/planes";

// Privada: publicar, difuminar.
export default function Route() {
  const { planId, mediaId, parada } = useLocalSearchParams<{
    planId: string;
    mediaId: string;
    parada: string;
  }>();
  return (
    <SessionGuard redirectTo="/perfil">
      {/* El gesto de volver se comería los arrastres que empiezan en el borde. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <PlanBlurScreen planId={planId} stopId={parada} mediaId={mediaId} />
    </SessionGuard>
  );
}
