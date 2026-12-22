import { useLocalSearchParams } from "expo-router";
import { LeaveTripScreen } from "../../../src/features/grupo";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <LeaveTripScreen tripId={tripId} />
    </PrivateScreen>
  );
}
