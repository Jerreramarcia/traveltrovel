import { useLocalSearchParams, useRouter } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import {
  canUploadPhotos,
  useTimelineMedia,
  useTripStopMedia,
} from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { usePlanInReview, usePlanStopMedia } from "../../../../src/features/planes";
import { TimelineScreen, useTrip } from "../../../../src/features/viajes";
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
 * El Plan recibe de aquí lo que es de otras features (`viajes` no conoce `medios`, `planes` ni
 * `grupo`): la portada y las miniaturas de las paradas, cuántas fotos hay, las fotos sueltas del
 * día, el carrusel de cada parada «Con fotos» (las del grupo y, en las paradas copiadas de un plan,
 * las suyas), cuántos viajeros sois y «Añadir». `?vista=fotos` lo abre «Con fotos» y `?dia=2` en
 * ese día.
 */
function Plan({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { vista, dia } = useLocalSearchParams<{ vista?: string; dia?: string }>();
  // La misma consulta que pinta el plan (sin petición extra).
  const { data: trip } = useTrip(tripId);
  const { data: travelers } = useTravelers(tripId);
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
  const timeline = useTimelineMedia(trip, tripId);
  // Con el plan de este viaje en revisión no se invita a publicarlo.
  const inReview = usePlanInReview(tripId);
  const day = Number(dia);
  return (
    <>
      <TimelineScreen
        tripId={tripId}
        mediaByStop={mediaByStop}
        covers={timeline.covers}
        thumbs={timeline.thumbs}
        mediaCount={timeline.mediaCount}
        moreForDay={timeline.moreForDay}
        travelerCount={travelers?.members.length ?? null}
        onRefreshMedia={() => Promise.all([refresh(), timeline.refresh()])}
        {...(inReview === null
          ? {
              onPublish: () => {
                router.push(`/publicar?viaje=${tripId}`);
              },
            }
          : {})}
        {...(vista === "fotos" ? { initialView: "photos" as const } : {})}
        {...(Number.isInteger(day) && day >= 1 ? { initialDay: day } : {})}
        {...(trip !== undefined && canUploadPhotos(trip)
          ? {
              onAdd: () => {
                router.push(`/viajes/${tripId}/anadir`);
              },
            }
          : {})}
      />
      {viewer}
    </>
  );
}
