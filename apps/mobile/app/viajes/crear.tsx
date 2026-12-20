import { PrivateScreen } from "../../src/features/perfil";
import { TripFormScreen } from "../../src/features/viajes";

export default function Route() {
  return (
    <PrivateScreen>
      <TripFormScreen />
    </PrivateScreen>
  );
}
