import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SettingsRow, SubScreen } from "./ui";

/** «Términos y privacidad»: los documentos los muestra `/legal/:doc`. */
export function LegalIndexScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SubScreen title={t("legalIndex.title")}>
      <SettingsRow
        label={t("legalIndex.terms")}
        onPress={() => {
          router.push("/legal/terminos-uso");
        }}
      />
      <SettingsRow
        label={t("legalIndex.privacy")}
        onPress={() => {
          router.push("/legal/privacidad");
        }}
      />
    </SubScreen>
  );
}
