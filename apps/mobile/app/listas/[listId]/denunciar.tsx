import { useLocalSearchParams } from "expo-router";
import { ReportScreen } from "../../../src/features/comunidad";

// Con cuenta (sin ella, la pantalla lleva a «Crea tu cuenta»): denunciar una lista pública.
export default function Route() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  return <ReportScreen planId={null} target="list" targetId={listId} />;
}
