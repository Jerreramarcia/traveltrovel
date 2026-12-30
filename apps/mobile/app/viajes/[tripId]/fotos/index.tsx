import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { AlbumScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <Album tripId={tripId} />
    </PrivateScreen>
  );
}

/** Cuántos viajeros las ven llega de aquí: `medios` no conoce `grupo`. */
function Album({ tripId }: { tripId: string }) {
  const { data } = useTravelers(tripId);
  return <AlbumScreen tripId={tripId} travelerCount={data?.members.length ?? null} />;
}
