import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../src/features/perfil";
import { AddPlaceScreen } from "../../../src/features/viajes";

export default function Route() {
  const { tripId, dia } = useLocalSearchParams<{ tripId: string; dia?: string }>();
  return (
    <PrivateScreen>
      <AddPlaceScreen tripId={tripId} day={Number(dia ?? "1") || 1} />
    </PrivateScreen>
  );
}
