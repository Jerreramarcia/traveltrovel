import { useLocalSearchParams } from "expo-router";
import { ListScreen } from "../../../src/features/guardados";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  return (
    <PrivateScreen>
      <ListScreen listId={listId} />
    </PrivateScreen>
  );
}
