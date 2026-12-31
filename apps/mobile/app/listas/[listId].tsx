import { useLocalSearchParams } from "expo-router";
import { PublicListScreen } from "../../src/features/guardados";

// Pública: una lista pública se ve por su enlace, sin cuenta (spec §2.6).
export default function Route() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  return <PublicListScreen listId={listId} />;
}
