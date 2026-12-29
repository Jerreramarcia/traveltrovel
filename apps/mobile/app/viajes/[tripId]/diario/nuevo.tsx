import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { AddMemoryScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <NewMemory tripId={tripId} />
    </PrivateScreen>
  );
}

/** Cuántos viajeros ven lo compartido llega de aquí: `medios` no conoce `grupo`. */
function NewMemory({ tripId }: { tripId: string }) {
  const { data } = useTravelers(tripId);
  return <AddMemoryScreen tripId={tripId} travelerCount={data?.members.length ?? null} />;
}
