import { WalletScreen } from "../../../../src/features/cartera";
import { PrivateScreen } from "../../../../src/features/perfil";
import { TripUploads } from "../../../../src/navigation/tripUploads";
import { useTripTabId } from "../../../../src/navigation/tripTabId";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <TripUploads tripId={tripId}>
        <WalletScreen tripId={tripId} />
      </TripUploads>
    </PrivateScreen>
  );
}
