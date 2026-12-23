import { PhotosEntry } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { useTripTabId } from "../../../../src/navigation/tripTabId";
import { ItineraryScreen } from "../../../../src/features/viajes";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <ItineraryScreen tripId={tripId} photosEntry={<PhotosEntry tripId={tripId} />} />
    </PrivateScreen>
  );
}
