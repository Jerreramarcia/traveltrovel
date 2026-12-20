import { DeleteAccountScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <DeleteAccountScreen />
    </PrivateScreen>
  );
}
