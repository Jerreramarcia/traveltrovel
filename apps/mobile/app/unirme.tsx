import { PasteLinkJoinScreen } from "../src/features/grupo";
import { PrivateScreen } from "../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <PasteLinkJoinScreen />
    </PrivateScreen>
  );
}
