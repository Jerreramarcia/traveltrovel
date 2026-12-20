import { zodResolver } from "@hookform/resolvers/zod";
import { EmailSchema } from "@app/contracts/schemas";
import { Button, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { z } from "zod";
import { recoverPassword } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen, TextAction } from "./AuthScreen";
import { FieldError, FormTextField } from "./fields";
import { setRecoveryEmail } from "./signupMemory";

const schema = z.object({ email: EmailSchema });
type Values = z.infer<typeof schema>;

export function RecoverScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  const submit = handleSubmit(async ({ email }) => {
    setFormError(null);
    // La API responde igual exista o no la cuenta, y la pantalla también.
    const result = await recoverPassword(email);
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    setRecoveryEmail(email);
    router.push("/nueva-clave");
  });

  return (
    <AuthScreen title={t("auth.recover.title")} subtitle={t("auth.recover.subtitle")}>
      <FormTextField
        control={control}
        name="email"
        label={t("auth.email")}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        errorMessage={errors.email ? t("auth.fieldErrors.email") : undefined}
      />
      <Text variant="secondary">{t("auth.recover.note")}</Text>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <Button
        label={t("auth.recover.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />
      <View style={styles.row}>
        <Text variant="secondary">{t("auth.recover.remembered")}</Text>
        <TextAction
          label={t("auth.recover.backToSignIn")}
          onPress={() => {
            router.replace("/entrar");
          }}
        />
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
