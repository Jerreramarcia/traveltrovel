import { useLocalSearchParams } from "expo-router";
import { ExpenseFormScreen } from "../../../../../src/features/gastos";
import { PrivateScreen } from "../../../../../src/features/perfil";

export default function Route() {
  const { tripId, expenseId } = useLocalSearchParams<{ tripId: string; expenseId: string }>();
  return (
    <PrivateScreen>
      <ExpenseFormScreen tripId={tripId} expenseId={expenseId} />
    </PrivateScreen>
  );
}
