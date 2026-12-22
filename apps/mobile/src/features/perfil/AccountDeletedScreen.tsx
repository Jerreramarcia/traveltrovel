import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SubScreen } from "./ui";

/** Pública a propósito: se muestra cuando ya no hay sesión. */
export function AccountDeletedScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SubScreen
      title={t("accountDeleted.title")}
      label={t("settings.done")}
      subtitle={t("accountDeleted.body")}
      badge="check"
      back={false}
      footer={
        <Button
          label={t("accountDeleted.home")}
          onPress={() => {
            router.dismissTo("/descubrir");
          }}
        />
      }
    />
  );
}
