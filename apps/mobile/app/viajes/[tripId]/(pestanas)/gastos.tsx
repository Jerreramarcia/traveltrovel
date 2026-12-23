import { ExpensesScreen } from "../../../../src/features/gastos";
import { PrivateScreen } from "../../../../src/features/perfil";
import { useTripTabId } from "../../../../src/navigation/tripTabId";

export default function Route() {
  const tripId = useTripTabId();
  return (
    <PrivateScreen>
      <ExpensesScreen tripId={tripId} />
    </PrivateScreen>
  );
}
