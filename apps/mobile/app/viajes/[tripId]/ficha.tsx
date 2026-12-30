import { useLocalSearchParams, useRouter } from "expo-router";
import { LeaveTripRow, TravelersSection } from "../../../src/features/grupo";
import { PrivateScreen } from "../../../src/features/perfil";
import { usePlanInReview } from "../../../src/features/planes";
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
 * La ficha recibe de aquí la sección de viajeros y «Salir del viaje»: `viajes` no conoce `grupo`.
 * El diario ya no está aquí: se abre desde la cabecera del Plan.
 */
function Ficha({ tripId }: { tripId: string }) {
  // La misma consulta que pinta la ficha (sin petición extra): la sección necesita tu rol.
  const { data: trip } = useTrip(tripId);
  const router = useRouter();
  const inReview = usePlanInReview(tripId);
  return (
    <TripDetailsScreen
      tripId={tripId}
      travelersSection={trip === undefined ? undefined : <TravelersSection trip={trip} />}
      leaveRow={<LeaveTripRow tripId={tripId} />}
      publishEntry={() => {
        router.push(inReview === null ? `/publicar?viaje=${tripId}` : `/mis-planes/${inReview}`);
      }}
      publishInReview={inReview !== null}
    />
  );
}
