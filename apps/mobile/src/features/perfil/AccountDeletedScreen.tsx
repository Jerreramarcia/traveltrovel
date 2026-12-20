import { Button, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "../identidad";

/** Pública a propósito: se muestra cuando ya no hay sesión. */
export function AccountDeletedScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <AuthScreen title={t("accountDeleted.title")}>
      <Text>{t("accountDeleted.body")}</Text>
      <Button
        label={t("accountDeleted.home")}
        onPress={() => {
          router.replace("/descubrir");
        }}
      />
    </AuthScreen>
  );
}
