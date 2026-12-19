import { EmailPasswordScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <EmailPasswordScreen />
    </PrivateScreen>
  );
}
