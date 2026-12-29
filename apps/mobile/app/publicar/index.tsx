import { SessionGuard } from "../../src/features/identidad";
import { ChooseTripScreen } from "../../src/features/planes";

// Privada: publicar, paso 1 (elegir el viaje).
export default function Route() {
  return (
    <SessionGuard redirectTo="/perfil">
      <ChooseTripScreen />
    </SessionGuard>
  );
}
