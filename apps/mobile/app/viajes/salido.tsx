import { useLocalSearchParams } from "expo-router";
import { LeftTripScreen } from "../../src/features/grupo";
import { PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  const { trip, organizer } = useLocalSearchParams<{ trip?: string; organizer?: string }>();
  return (
    <PrivateScreen>
      <LeftTripScreen trip={trip ?? ""} organizer={organizer ?? ""} />
    </PrivateScreen>
  );
}
