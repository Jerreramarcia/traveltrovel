import { useLocalSearchParams } from "expo-router";
import { TravelersSection } from "../../../src/features/grupo";
import { PrivateScreen } from "../../../src/features/perfil";
import { TripDetailsScreen, useTrip } from "../../../src/features/viajes";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <Ficha tripId={tripId} />
    </PrivateScreen>
  );
}

/** La ficha recibe la sección de viajeros desde aquí: `viajes` no conoce `grupo`. */
function Ficha({ tripId }: { tripId: string }) {
  // La misma consulta que pinta la ficha (sin petición extra): la sección necesita tu rol.
  const { data: trip } = useTrip(tripId);
  return (
    <TripDetailsScreen
      tripId={tripId}
      travelersSection={trip === undefined ? undefined : <TravelersSection trip={trip} />}
    />
  );
}
