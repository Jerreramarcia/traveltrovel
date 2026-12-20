import { ConnectedAccountsScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <ConnectedAccountsScreen />
    </PrivateScreen>
  );
}
