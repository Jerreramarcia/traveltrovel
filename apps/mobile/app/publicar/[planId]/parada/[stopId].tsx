import { useLocalSearchParams } from "expo-router";
import { SessionGuard } from "../../../../src/features/identidad";
import { StopAlbumScreen } from "../../../../src/features/planes";

// Privada: publicar, álbum de una parada.
export default function Route() {
  const { planId, stopId } = useLocalSearchParams<{ planId: string; stopId: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <StopAlbumScreen planId={planId} stopId={stopId} />
    </SessionGuard>
  );
}
