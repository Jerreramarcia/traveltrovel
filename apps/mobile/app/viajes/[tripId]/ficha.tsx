import { useLocalSearchParams } from "expo-router";
import { LeaveTripRow, TravelersSection } from "../../../src/features/grupo";
import { DiaryRow } from "../../../src/features/medios";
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

/**
 * La ficha recibe de aquí el diario, la sección de viajeros y «Salir del viaje»: `viajes` no conoce
 * `medios` ni `grupo`.
 */
function Ficha({ tripId }: { tripId: string }) {
  // La misma consulta que pinta la ficha (sin petición extra): la sección necesita tu rol.
  const { data: trip } = useTrip(tripId);
  return (
    <TripDetailsScreen
      tripId={tripId}
      diaryRow={<DiaryRow tripId={tripId} />}
      travelersSection={trip === undefined ? undefined : <TravelersSection trip={trip} />}
      leaveRow={<LeaveTripRow tripId={tripId} />}
    />
  );
}
