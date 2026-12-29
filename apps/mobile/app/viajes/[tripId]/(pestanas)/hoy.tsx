import { TodayBookingsOfTrip } from "../../../../src/features/cartera";
import { AddButton } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { todayOffline } from "../../../../src/navigation/offlineToday";
import { TripUploads } from "../../../../src/navigation/tripUploads";
import { useTripTabId } from "../../../../src/navigation/tripTabId";
import { TodayScreen } from "../../../../src/features/viajes";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <TripUploads tripId={tripId}>
        <TodayScreen
          addButton={<AddButton tripId={tripId} />}
          tripId={tripId}
          extra={<TodayBookingsOfTrip tripId={tripId} />}
          offline={todayOffline}
        />
      </TripUploads>
    </PrivateScreen>
  );
}
