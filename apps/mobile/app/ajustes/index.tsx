import { useUnsentChanges } from "../../src/features/gastos";
import { SettingsScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  // Cambios de gastos sin enviar: cerrar sesión avisa antes de perderlos.
  const unsentChanges = useUnsentChanges();
  return (
    <PrivateScreen>
      <SettingsScreen unsentChanges={unsentChanges} />
    </PrivateScreen>
  );
}
