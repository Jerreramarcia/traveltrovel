import { useLocalSearchParams } from "expo-router";
import { UploadsSheet } from "../../../src/features/medios";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <UploadsSheet tripId={tripId} />
    </PrivateScreen>
  );
}
