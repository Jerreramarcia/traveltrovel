import { SessionGuard } from "../../src/features/identidad";
import { useLocalSearchParams } from "expo-router";
import { ChooseTripScreen } from "../../src/features/planes";

// Privada: publicar, paso 1 (elegir el viaje).
export default function Route() {
  const { viaje } = useLocalSearchParams<{ viaje?: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <ChooseTripScreen tripId={viaje} />
    </SessionGuard>
  );
}
