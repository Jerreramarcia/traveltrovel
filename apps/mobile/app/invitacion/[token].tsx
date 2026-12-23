import { useLocalSearchParams } from "expo-router";
import { InvitationScreen } from "../../src/features/grupo";

// Ruta pública (sin `SessionGuard`): sin sesión ofrece entrar o crear la cuenta y unirse.
export default function Route() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <InvitationScreen token={token} />;
}
