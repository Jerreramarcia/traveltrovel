import { SessionGuard } from "../../src/features/identidad";
import { MyPlansScreen } from "../../src/features/planes";

// Privada: «Mis planes publicados» (entrada provisional hasta la tarea 16).
export default function Route() {
  return (
    <SessionGuard redirectTo="/perfil">
      <MyPlansScreen />
    </SessionGuard>
  );
}
