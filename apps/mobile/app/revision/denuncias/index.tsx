import { SessionGuard } from "../../../src/features/identidad";
import { ModerationQueueScreen } from "../../../src/features/comunidad";

// Privada: la bandeja de moderación (solo cuentas revisoras; lo decide la API).
export default function Route() {
  return (
    <SessionGuard redirectTo="/perfil">
      <ModerationQueueScreen />
    </SessionGuard>
  );
}
