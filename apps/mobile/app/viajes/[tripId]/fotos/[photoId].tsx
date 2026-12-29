import { useLocalSearchParams } from "expo-router";
import { PhotoViewerScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId, photoId, mover } = useLocalSearchParams<{
    tripId: string;
    photoId: string;
    mover?: string;
  }>();
  return (
    <PrivateScreen>
      <PhotoViewerScreen tripId={tripId} photoId={photoId} moving={mover === "1"} />
    </PrivateScreen>
  );
}
