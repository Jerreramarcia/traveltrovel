import { NewListScreen } from "../../../src/features/guardados";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <NewListScreen />
    </PrivateScreen>
  );
}
