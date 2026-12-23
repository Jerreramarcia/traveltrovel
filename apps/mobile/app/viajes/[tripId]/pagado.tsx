import { useLocalSearchParams } from "expo-router";
import { SettledScreen } from "../../../src/features/gastos";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId, from, to } = useLocalSearchParams<{ tripId: string; from: string; to: string }>();
  return (
    <PrivateScreen>
      <SettledScreen tripId={tripId} from={from} to={to} />
    </PrivateScreen>
  );
}
