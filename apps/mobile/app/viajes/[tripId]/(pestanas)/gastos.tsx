import { useLocalSearchParams } from "expo-router";
import { ExpensesScreen } from "../../../../src/features/gastos";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <ExpensesScreen tripId={tripId} />
    </PrivateScreen>
  );
}
