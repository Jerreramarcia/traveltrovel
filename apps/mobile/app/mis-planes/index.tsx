import { SessionGuard } from "../../src/features/identidad";
import { MyPlansScreen } from "../../src/features/planes";

// Privada: «Mis planes publicados».
export default function Route() {
  return (
    <SessionGuard redirectTo="/perfil">
      <MyPlansScreen />
    </SessionGuard>
  );
}
