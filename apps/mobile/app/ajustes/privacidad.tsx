import { PrivacyScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <PrivacyScreen />
    </PrivateScreen>
  );
}
