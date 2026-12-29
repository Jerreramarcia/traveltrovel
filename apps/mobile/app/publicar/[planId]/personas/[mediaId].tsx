import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../../src/features/identidad";
import { PeopleScreen } from "../../../../src/features/planes";

// Privada: publicar, foto con personas.
export default function Route() {
  const { planId, mediaId, parada } = useLocalSearchParams<{
    planId: string;
    mediaId: string;
    parada: string;
  }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <PeopleScreen planId={planId} stopId={parada} mediaId={mediaId} />
    </SessionGuard>
  );
}
