import { useLocalSearchParams } from "expo-router";
import { ReviewChangesScreen } from "../../../src/features/gastos";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <ReviewChangesScreen tripId={tripId} />
    </PrivateScreen>
  );
}
