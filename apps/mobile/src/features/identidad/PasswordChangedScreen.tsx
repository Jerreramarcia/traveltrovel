import { Button, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "./AuthScreen";

export function PasswordChangedScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <AuthScreen title={t("auth.changed.title")}>
      <Text>{t("auth.changed.body")}</Text>
      <Button
        label={t("auth.changed.signIn")}
        onPress={() => {
          router.replace("/entrar");
        }}
      />
    </AuthScreen>
  );
}
