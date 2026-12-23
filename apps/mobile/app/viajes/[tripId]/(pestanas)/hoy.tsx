import { TodayBookingsOfTrip } from "../../../../src/features/cartera";
import { PrivateScreen } from "../../../../src/features/perfil";
import { todayOffline } from "../../../../src/navigation/offlineToday";
import { useTripTabId } from "../../../../src/navigation/tripTabId";
import { TodayScreen } from "../../../../src/features/viajes";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <TodayScreen
        tripId={tripId}
        extra={<TodayBookingsOfTrip tripId={tripId} />}
        offline={todayOffline}
      />
    </PrivateScreen>
  );
}
