import { useLocalSearchParams } from "expo-router";
import { BookingCodeScreen } from "../../../../../src/features/cartera";
import { PrivateScreen } from "../../../../../src/features/perfil";

export default function Route() {
  const { tripId, bookingId } = useLocalSearchParams<{ tripId: string; bookingId: string }>();
  return (
    <PrivateScreen>
      <BookingCodeScreen tripId={tripId} bookingId={bookingId} />
    </PrivateScreen>
  );
}
