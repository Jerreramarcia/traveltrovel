import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../../src/features/perfil";
import { TimelineScreen } from "../../../../src/features/viajes";

export default function Route() {
  const { tripId, dayNumber } = useLocalSearchParams<{ tripId: string; dayNumber: string }>();
  return (
    <PrivateScreen>
      <TimelineScreen tripId={tripId} dayNumber={Number(dayNumber) || 1} />
    </PrivateScreen>
  );
}
