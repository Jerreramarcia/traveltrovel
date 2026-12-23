import { useLocalSearchParams } from "expo-router";
import { PhotosScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <PhotosScreen tripId={tripId} />
    </PrivateScreen>
  );
}
