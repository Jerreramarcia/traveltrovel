import { useLocalSearchParams } from "expo-router";
import { DayGridScreen } from "../../../../../src/features/medios";
import { PrivateScreen } from "../../../../../src/features/perfil";

export default function Route() {
  const { tripId, dayNumber, seleccionar } = useLocalSearchParams<{
    tripId: string;
    dayNumber: string;
    seleccionar?: string;
  }>();
  return (
    <PrivateScreen>
      <DayGridScreen
        tripId={tripId}
        dayNumber={Number(dayNumber)}
        selecting={seleccionar === "1"}
      />
    </PrivateScreen>
  );
}
