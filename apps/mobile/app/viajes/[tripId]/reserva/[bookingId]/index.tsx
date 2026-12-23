import { useLocalSearchParams } from "expo-router";
import { BookingDetailScreen } from "../../../../../src/features/cartera";
import { PrivateScreen } from "../../../../../src/features/perfil";

export default function Route() {
  const { tripId, bookingId } = useLocalSearchParams<{ tripId: string; bookingId: string }>();
  return (
    <PrivateScreen>
      <BookingDetailScreen tripId={tripId} bookingId={bookingId} />
    </PrivateScreen>
  );
}
