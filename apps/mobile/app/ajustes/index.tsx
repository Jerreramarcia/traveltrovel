import { useUnsentChanges } from "../../src/features/gastos";
import { useUnsentUploads } from "../../src/features/medios";
import { SettingsScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  // Cambios de gastos y fotos sin enviar: cerrar sesión avisa antes de perderlos.
  const unsentChanges = useUnsentChanges();
  const unsentUploads = useUnsentUploads();
  return (
    <PrivateScreen>
      <SettingsScreen unsentChanges={unsentChanges} unsentUploads={unsentUploads} />
    </PrivateScreen>
  );
}
