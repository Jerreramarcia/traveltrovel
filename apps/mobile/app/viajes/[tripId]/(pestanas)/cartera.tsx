import { WalletScreen } from "../../../../src/features/cartera";
import { PrivateScreen } from "../../../../src/features/perfil";
import { useTripTabId } from "../../../../src/navigation/tripTabId";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <WalletScreen tripId={tripId} />
    </PrivateScreen>
  );
}
