import { useTranslation } from "react-i18next";
import { PrivateScreen } from "../../../../src/features/perfil";
import { AuthScreen } from "../../../../src/ui";

// Marcador: la tarea 16 lo sustituye por la pantalla de Gastos.
export default function Route() {
  const { t } = useTranslation();
  return (
    <PrivateScreen>
      <AuthScreen label={t("viajes.tabs.expenses")} title={t("viajes.tabs.expenses")} />
    </PrivateScreen>
  );
}
