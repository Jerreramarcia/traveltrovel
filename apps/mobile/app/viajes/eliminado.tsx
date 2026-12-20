import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../src/features/perfil";
import { TripDeletedScreen } from "../../src/features/viajes";

export default function Route() {
  const { name } = useLocalSearchParams<{ name?: string }>();
  return (
    <PrivateScreen>
      <TripDeletedScreen name={name ?? ""} />
    </PrivateScreen>
  );
}
