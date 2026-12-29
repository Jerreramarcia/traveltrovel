import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { DetailsScreen } from "../../../src/features/planes";

// Privada: publicar, paso 2. `faltan` son los campos que faltaban al enviar.
export default function Route() {
  const { planId, faltan } = useLocalSearchParams<{ planId: string; faltan?: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <DetailsScreen planId={planId} missing={faltan} />
    </SessionGuard>
  );
}
