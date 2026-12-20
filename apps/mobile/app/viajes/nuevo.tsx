import { PrivateScreen } from "../../src/features/perfil";
import { NewTripScreen } from "../../src/features/viajes";

export default function Route() {
  return (
    <PrivateScreen>
      <NewTripScreen />
    </PrivateScreen>
  );
}
