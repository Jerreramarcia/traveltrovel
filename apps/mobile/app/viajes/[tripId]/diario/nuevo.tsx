import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { AddMemoryScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId, dayNumber, stopId } = useLocalSearchParams<{
    tripId: string;
    dayNumber?: string;
    stopId?: string;
  }>();
  return (
    <PrivateScreen>
      <NewMemory
        tripId={tripId}
        // Desde una parada («Escribir un recuerdo»), ya viene colocado.
        initialPlace={
          dayNumber === undefined
            ? undefined
            : { dayNumber: Number(dayNumber), stopId: stopId ?? null }
        }
      />
    </PrivateScreen>
  );
}

/** Cuántos viajeros ven lo compartido llega de aquí: `medios` no conoce `grupo`. */
function NewMemory({
  tripId,
  initialPlace,
}: {
  tripId: string;
  initialPlace: { dayNumber: number; stopId: string | null } | undefined;
}) {
  const { data } = useTravelers(tripId);
  return (
    <AddMemoryScreen
      tripId={tripId}
      travelerCount={data?.members.length ?? null}
      initialPlace={initialPlace}
    />
  );
}
