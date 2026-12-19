import { zodResolver } from "@hookform/resolvers/zod";
import { EmailSchema } from "@app/contracts/schemas";
import { Button, colors, fonts, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { z } from "zod";
import { login } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen, TextAction } from "./AuthScreen";
import { FieldError, FormTextField } from "./fields";
import { GoogleButton } from "./GoogleButton";
import { PrivacyLink, TermsLink } from "./LegalLinks";
import { useSession } from "./useSession";

const schema = z.object({ email: EmailSchema, password: z.string().min(1).max(128) });
type Values = z.infer<typeof schema>;

export function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const session = useSession();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    const result = await login(values);
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    await session.signIn(result.data);
  });

  return (
    <AuthScreen title={t("auth.login.brand")} subtitle={t("auth.login.tagline")}>
      <FormTextField
        control={control}
        name="email"
        label={t("auth.email")}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        errorMessage={errors.email ? t("auth.fieldErrors.email") : undefined}
      />
      <FormTextField
        control={control}
        name="password"
        label={t("auth.password")}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        errorMessage={errors.password ? t("auth.fieldErrors.passwordRequired") : undefined}
      />
      <TextAction
        label={t("auth.login.forgot")}
        onPress={() => {
          router.push("/recuperar");
        }}
      />
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <Button
        label={t("auth.login.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />

      <Text variant="secondary">{t("auth.login.orContinue")}</Text>
      <View style={styles.providers}>
        <View style={styles.apple}>
          <Button label={t("auth.login.apple")} variant="secondary" disabled onPress={() => {}} />
          <NativeText style={styles.soon}>{t("auth.login.soon")}</NativeText>
        </View>
        <GoogleButton />
      </View>

      <TextAction
        label={t("auth.login.explore")}
        onPress={() => {
          router.replace("/descubrir");
        }}
      />
      <View style={styles.row}>
        <Text variant="secondary">{t("auth.login.noAccount")}</Text>
        <TextAction
          label={t("auth.login.createAccount")}
          onPress={() => {
            router.push("/crear-cuenta");
          }}
        />
      </View>
      <NativeText style={styles.notice}>
        {t("auth.login.noticePrefix")}
        <TermsLink />
        {t("auth.login.noticeAnd")}
        <PrivacyLink />
        {t("auth.login.noticeSuffix")}
      </NativeText>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  providers: { gap: spacing.md },
  apple: { gap: spacing.xs },
  soon: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  notice: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
});
