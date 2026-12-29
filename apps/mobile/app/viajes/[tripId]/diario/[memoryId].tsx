import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { AddMemoryScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId, memoryId } = useLocalSearchParams<{ tripId: string; memoryId: string }>();
  return (
    <PrivateScreen>
      <EditMemory tripId={tripId} memoryId={memoryId} />
    </PrivateScreen>
  );
}

/** Cuántos viajeros ven lo compartido llega de aquí: `medios` no conoce `grupo`. */
function EditMemory({ tripId, memoryId }: { tripId: string; memoryId: string }) {
  const { data } = useTravelers(tripId);
  return (
    <AddMemoryScreen
      tripId={tripId}
      memoryId={memoryId}
      travelerCount={data?.members.length ?? null}
    />
  );
}
