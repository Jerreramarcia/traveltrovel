import { SessionGuard } from "../../src/features/identidad";
import { ReviewQueueScreen } from "../../src/features/planes";

// Privada: «Revisar planes» (solo cuentas revisoras; lo decide la API).
export default function Route() {
  return (
    <SessionGuard redirectTo="/perfil">
      <ReviewQueueScreen />
    </SessionGuard>
  );
}
