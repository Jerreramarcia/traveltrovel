import { zodResolver } from "@hookform/resolvers/zod";
import { OtpCodeSchema, PasswordSchema } from "@app/contracts/schemas";
import { Button, colors, spacing, typography } from "@app/ui";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { z } from "zod";
import { setNewPassword } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen } from "../../ui";
import { FieldError, FormCodeField, FormTextField } from "../../ui";
import { clearRecoveryEmail, peekRecoveryEmail } from "./signupMemory";

const schema = z
  .object({ code: OtpCodeSchema, password: PasswordSchema, repeat: z.string() })
  .refine((values) => values.password === values.repeat, { path: ["repeat"] });
type Values = z.infer<typeof schema>;

export function NewPasswordScreen() {
  const email = peekRecoveryEmail();
  if (email === null) return <Redirect href="/recuperar" />;
  return <NewPasswordForm email={email} />;
}

function NewPasswordForm({ email }: { email: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/entrar");
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { code: "", password: "", repeat: "" },
  });

  const submit = handleSubmit(async ({ code, password }) => {
    setFormError(null);
    const result = await setNewPassword({ email, code, password });
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    clearRecoveryEmail();
    router.replace("/clave-cambiada");
  });

  return (
    <AuthScreen
      title={t("auth.newPassword.title")}
      subtitle={t("auth.newPassword.subtitle")}
      label={t("auth.labels.newPassword")}
      onBack={goBack}
      gap={spacing.md}
      footer={
        <Button
          label={t("auth.newPassword.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <NativeText style={styles.sent}>{t("auth.newPassword.sent", { email })}</NativeText>
      <FormCodeField
        control={control}
        name="code"
        label={t("auth.code")}
        errorMessage={errors.code ? t("auth.fieldErrors.code") : undefined}
      />
      <FormTextField
        control={control}
        name="password"
        label={t("auth.newPassword.newPassword")}
        icon="lock"
        placeholder={t("auth.placeholders.password")}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        errorMessage={errors.password ? t("auth.fieldErrors.password") : undefined}
      />
      <FormTextField
        control={control}
        name="repeat"
        label={t("auth.newPassword.repeat")}
        icon="lock"
        placeholder={t("auth.placeholders.repeat")}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        errorMessage={errors.repeat ? t("auth.fieldErrors.repeat") : undefined}
      />
      <NativeText style={styles.note}>{t("auth.newPassword.note")}</NativeText>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  sent: { ...typography.bodyText, color: colors.textBody },
  note: { ...typography.captionSmall, color: colors.textSecondary },
});
