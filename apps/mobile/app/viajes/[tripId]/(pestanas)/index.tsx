import { useLocalSearchParams } from "expo-router";
import { PhotosEntry, useTripStopMedia } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { usePlanStopMedia } from "../../../../src/features/planes";
import { ItineraryScreen, useTrip } from "../../../../src/features/viajes";
import { TripUploads } from "../../../../src/navigation/tripUploads";
import { useTripTabId } from "../../../../src/navigation/tripTabId";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <TripUploads tripId={tripId}>
        <Plan tripId={tripId} />
      </TripUploads>
    </PrivateScreen>
  );
}

/**
 * El plan recibe de aquí las fotos por parada: las del diario y, en las paradas copiadas de un
 * plan, las suyas (`viajes` no conoce `medios` ni `planes`). `?vista=fotos` lo abre «Con fotos».
 */
function Plan({ tripId }: { tripId: string }) {
  const { vista } = useLocalSearchParams<{ vista?: string }>();
  // La misma consulta que pinta el plan (sin petición extra).
  const { data: trip } = useTrip(tripId);
  const stops = trip?.days.flatMap((day) => day.stops) ?? [];
  const plan = usePlanStopMedia(
    stops.flatMap((stop) =>
      // Un viaje guardado en el móvil antes de la fase 6a no trae `sourcePlan`.
      stop.sourcePlan
        ? [{ stopId: stop.id, planId: stop.sourcePlan.planId, planStopId: stop.sourcePlan.stopId }]
        : [],
    ),
  );
  const { mediaByStop, viewer, refresh } = useTripStopMedia(
    tripId,
    stops.map((stop) => ({ id: stop.id, name: stop.place.name })),
    plan,
  );
  return (
    <>
      <ItineraryScreen
        tripId={tripId}
        photosEntry={<PhotosEntry tripId={tripId} />}
        mediaByStop={mediaByStop}
        onRefreshMedia={refresh}
        initialView={vista === "fotos" ? "photos" : "compact"}
      />
      {viewer}
    </>
  );
}
