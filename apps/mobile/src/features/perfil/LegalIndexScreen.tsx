import { ListRow, ListSection } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SubScreen } from "./ui";

/** «Términos y privacidad»: los documentos los muestra `/legal/:doc`. */
export function LegalIndexScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SubScreen title={t("legalIndex.title")} label={t("settings.title")}>
      <ListSection>
        <ListRow
          icon="file"
          label={t("legalIndex.terms")}
          trailing="chevron"
          onPress={() => {
            router.push("/legal/terminos-uso");
          }}
        />
        <ListRow
          icon="file"
          label={t("legalIndex.privacy")}
          trailing="chevron"
          onPress={() => {
            router.push("/legal/privacidad");
          }}
        />
      </ListSection>
    </SubScreen>
  );
}
