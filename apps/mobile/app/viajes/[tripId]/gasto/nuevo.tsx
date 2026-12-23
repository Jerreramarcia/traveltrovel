import { useLocalSearchParams } from "expo-router";
import { ExpenseFormScreen } from "../../../../src/features/gastos";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <ExpenseFormScreen tripId={tripId} />
    </PrivateScreen>
  );
}
