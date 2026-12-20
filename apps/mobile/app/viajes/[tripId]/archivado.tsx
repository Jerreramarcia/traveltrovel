import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../src/features/perfil";
import { TripArchivedScreen } from "../../../src/features/viajes";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <TripArchivedScreen tripId={tripId} />
    </PrivateScreen>
  );
}
