import { zodResolver } from "@hookform/resolvers/zod";
import { EmailSchema } from "@app/contracts/schemas";
import { Button, Card, colors, Icon, iconSize, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { z } from "zod";
import { recoverPassword } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, InlinePrompt } from "../../ui";
import { FieldError, FormTextField } from "../../ui";
import { setRecoveryEmail } from "./signupMemory";

const schema = z.object({ email: EmailSchema });
type Values = z.infer<typeof schema>;

export function RecoverScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/entrar");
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
    <AuthScreen
      title={t("auth.recover.title")}
      subtitle={t("auth.recover.subtitle")}
      label={t("auth.labels.recover")}
      onBack={goBack}
      gap={spacing.md}
      footer={
        <Button
          label={t("auth.recover.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <FormTextField
        control={control}
        name="email"
        label={t("auth.email")}
        icon="mail"
        placeholder={t("auth.placeholders.email")}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        errorMessage={errors.email ? t("auth.fieldErrors.email") : undefined}
      />
      <Card>
        <View style={styles.note}>
          <Icon name="shield" size={iconSize.row} color={colors.accent} />
          <NativeText style={styles.noteText}>{t("auth.recover.note")}</NativeText>
        </View>
      </Card>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <InlinePrompt
        text={t("auth.recover.remembered")}
        action={{
          label: t("auth.recover.backToSignIn"),
          onPress: () => {
            router.dismissTo("/entrar");
          },
        }}
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm2 },
  noteText: { ...typography.caption, flex: 1, color: colors.textBody },
});
