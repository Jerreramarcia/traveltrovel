import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../../src/features/grupo";
import { StopMediaSection, useRefreshTripMedia } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { StopCardScreen } from "../../../../src/features/viajes";

export default function Route() {
  return (
    <PrivateScreen>
      <Stop />
    </PrivateScreen>
  );
}

/** Las fotos y los viajeros llegan de aquí: `viajes` no conoce `medios` ni `grupo`. */
function Stop() {
  const { tripId, stopId } = useLocalSearchParams<{ tripId: string; stopId: string }>();
  const { data } = useTravelers(tripId);
  const refreshMedia = useRefreshTripMedia(tripId);
  return (
    <StopCardScreen
      tripId={tripId}
      stopId={stopId}
      alsoRefresh={[refreshMedia]}
      media={(slot) => (
        <StopMediaSection
          tripId={tripId}
          stopId={stopId}
          travelerCount={data?.members.length ?? null}
          {...slot}
        />
      )}
    />
  );
}
