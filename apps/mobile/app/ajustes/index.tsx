import { SettingsScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <SettingsScreen />
    </PrivateScreen>
  );
}
