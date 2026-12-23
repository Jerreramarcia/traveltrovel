import { useLocalSearchParams } from "expo-router";
import { PickPhotosScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <PickPhotosScreen tripId={tripId} />
    </PrivateScreen>
  );
}
