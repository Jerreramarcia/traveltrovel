import { useLocalSearchParams } from "expo-router";
import { BookingFormScreen } from "../../../../src/features/cartera";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <BookingFormScreen tripId={tripId} />
    </PrivateScreen>
  );
}
