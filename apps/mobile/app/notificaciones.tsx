import { NotificationsScreen } from "../src/features/notificaciones";
import { PrivateScreen } from "../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <NotificationsScreen />
    </PrivateScreen>
  );
}
