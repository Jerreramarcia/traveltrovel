import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../../src/features/perfil";
import { StopCardScreen } from "../../../../src/features/viajes";

export default function Route() {
  const { tripId, stopId } = useLocalSearchParams<{ tripId: string; stopId: string }>();
  return (
    <PrivateScreen>
      <StopCardScreen tripId={tripId} stopId={stopId} />
    </PrivateScreen>
  );
}
