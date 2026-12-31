import { useLocalSearchParams } from "expo-router";
import { NewListScreen } from "../../../../src/features/guardados";
import { PrivateScreen } from "../../../../src/features/perfil";

// «Editar lista»: el nombre y quién la ve. Solo quien la creó (la API da 403 al resto).
export default function Route() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  return (
    <PrivateScreen>
      <NewListScreen listId={listId} />
    </PrivateScreen>
  );
}
