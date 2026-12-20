import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../src/features/perfil";
import { ItineraryEditScreen } from "../../../src/features/viajes";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <ItineraryEditScreen tripId={tripId} />
    </PrivateScreen>
  );
}
