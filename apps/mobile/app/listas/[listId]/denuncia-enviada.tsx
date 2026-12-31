import { useLocalSearchParams } from "expo-router";
import { ReportSentScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: Denuncia enviada de una lista, en el sitio de Denunciar.
export default function Route() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  return (
    <SessionGuard redirectTo="/descubrir">
      <ReportSentScreen planId={null} target="list" targetId={listId} />
    </SessionGuard>
  );
}
