import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "./AuthScreen";

export function PasswordChangedScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  function signIn() {
    router.dismissTo("/entrar");
  }
  return (
    <AuthScreen
      title={t("auth.changed.title")}
      subtitle={t("auth.changed.body")}
      badge="lock"
      label={t("auth.labels.changed")}
      onBack={signIn}
      footer={<Button label={t("auth.changed.signIn")} onPress={signIn} />}
    />
  );
}
