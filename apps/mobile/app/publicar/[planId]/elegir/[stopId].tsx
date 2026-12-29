import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../../src/features/identidad";
import { ChooseMediaScreen } from "../../../../src/features/planes";

// Privada: publicar, elegir qué se publica.
export default function Route() {
  const { planId, stopId } = useLocalSearchParams<{ planId: string; stopId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <ChooseMediaScreen planId={planId} stopId={stopId} />
    </SessionGuard>
  );
}
