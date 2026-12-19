import { NotificationsScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <NotificationsScreen />
    </PrivateScreen>
  );
}
