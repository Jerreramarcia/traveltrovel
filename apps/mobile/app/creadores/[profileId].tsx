import { useLocalSearchParams } from "expo-router";
import { CreatorScreen } from "../../src/features/comunidad";

// Pública: la página de un creador sin «Perfil público», por su id. Con «Perfil público» el enlace
// del autor va a `/perfil/<usuario>`; las dos rutas pintan la misma pantalla.
export default function Route() {
  const { profileId } = useLocalSearchParams<{ profileId: string }>();
  return <CreatorScreen creator={{ profileId }} />;
}
