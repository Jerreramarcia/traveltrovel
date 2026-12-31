import { useLocalSearchParams } from "expo-router";
import { CreatorScreen } from "../../src/features/comunidad";

// Pública: la página de un creador con «Perfil público», por su `@usuario`. Vive junto a la
// pestaña Perfil (`(tabs)/perfil`): `/perfil` sigue siendo la pestaña y `/perfil/<usuario>`, esta.
export default function Route() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <CreatorScreen creator={{ username }} />;
}
