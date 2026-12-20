import { EditProfileScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <EditProfileScreen />
    </PrivateScreen>
  );
}
