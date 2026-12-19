import { CurrencyScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <CurrencyScreen />
    </PrivateScreen>
  );
}
