import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { PickMediaScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <Pick tripId={tripId} />
    </PrivateScreen>
  );
}

/** Cuántos viajeros las verán llega de aquí: `medios` no conoce `grupo`. */
function Pick({ tripId }: { tripId: string }) {
  const { data } = useTravelers(tripId);
  return <PickMediaScreen tripId={tripId} travelerCount={data?.members.length ?? null} />;
}
