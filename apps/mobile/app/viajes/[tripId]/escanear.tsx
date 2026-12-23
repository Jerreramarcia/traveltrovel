import { useLocalSearchParams } from "expo-router";
import { ScanReceiptScreen } from "../../../src/features/gastos";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <PrivateScreen>
      <ScanReceiptScreen tripId={tripId} />
    </PrivateScreen>
  );
}
