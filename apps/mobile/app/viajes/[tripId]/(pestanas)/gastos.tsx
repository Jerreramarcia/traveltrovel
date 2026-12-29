import { ExpensesScreen } from "../../../../src/features/gastos";
import { PrivateScreen } from "../../../../src/features/perfil";
import { TripUploads } from "../../../../src/navigation/tripUploads";
import { useTripTabId } from "../../../../src/navigation/tripTabId";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <TripUploads tripId={tripId}>
        <ExpensesScreen tripId={tripId} />
      </TripUploads>
    </PrivateScreen>
  );
}
