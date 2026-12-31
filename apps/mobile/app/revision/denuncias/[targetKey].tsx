import { useLocalSearchParams } from "expo-router";
import { ModerationItemScreen } from "../../../src/features/comunidad";
import { SessionGuard } from "../../../src/features/identidad";

// Privada: lo denunciado de una cosa (`<tipo>:<id>`), para ocultarlo, descartarlo o quitar la
// insignia.
export default function Route() {
  const { targetKey } = useLocalSearchParams<{ targetKey: string }>();
  return (
    <SessionGuard redirectTo="/perfil">
      <ModerationItemScreen targetKey={targetKey} />
    </SessionGuard>
  );
}
