import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../src/features/identidad";
import { DetailsScreen } from "../../../src/features/planes";

// Privada: publicar, paso 2. `faltan` son los campos que faltaban al enviar; `volver=corregir`, que
// se ha abierto desde «Corregir plan».
export default function Route() {
  const { planId, faltan, volver } = useLocalSearchParams<{
    planId: string;
    faltan?: string;
    volver?: string;
  }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <DetailsScreen planId={planId} missing={faltan} fixing={volver === "corregir"} />
    </SessionGuard>
  );
}
