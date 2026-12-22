import { useLocalSearchParams } from "expo-router";
import { TravelersScreen } from "../../../src/features/grupo";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <TravelersScreen tripId={tripId} />
    </PrivateScreen>
  );
}
