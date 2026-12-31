import { HiddenCreatorsScreen } from "../../src/features/comunidad";
import { PrivateScreen } from "../../src/features/perfil";

// Ajustes › Privacidad › «Creadores ocultos»: a quién he dejado de ver, con «Volver a ver».
export default function Route() {
  return (
    <PrivateScreen>
      <HiddenCreatorsScreen />
    </PrivateScreen>
  );
}
