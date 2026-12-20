import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../src/features/perfil";
import { TripFormScreen } from "../../../src/features/viajes";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <TripFormScreen tripId={tripId} />
    </PrivateScreen>
  );
}
