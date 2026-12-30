import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../../src/features/identidad";
import { StopMediaScreen } from "../../../../src/features/planes";

// Privada: publicar, las fotos de una parada. En la maqueta, `pregunta` abre la de personas.
export default function Route() {
  const { planId, stopId, pregunta } = useLocalSearchParams<{
    planId: string;
    stopId: string;
    pregunta?: string;
  }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <StopMediaScreen
        planId={planId}
        stopId={stopId}
        ask={process.env.EXPO_PUBLIC_MAQUETA === "1" ? pregunta : undefined}
      />
    </SessionGuard>
  );
}
