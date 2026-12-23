import { ExpensesHelpScreen } from "../../../src/features/gastos";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <ExpensesHelpScreen />
    </PrivateScreen>
  );
}
