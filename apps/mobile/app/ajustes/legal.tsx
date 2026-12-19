import { LegalIndexScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <LegalIndexScreen />
    </PrivateScreen>
  );
}
