import { zodResolver } from "@hookform/resolvers/zod";
import {
  EmailSchema,
  LEGAL_DOCUMENT_KEYS,
  NameSchema,
  PasswordSchema,
} from "@app/contracts/schemas";
import { Button, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { z } from "zod";
import { register } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen, TextAction } from "./AuthScreen";
import { FieldError, FormCheckbox, FormTextField } from "./fields";
import { PrivacyLink, TermsLink } from "./LegalLinks";
import { setPendingSignup } from "./signupMemory";

const schema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  adult: z.boolean().refine((value) => value),
  terms: z.boolean().refine((value) => value),
  news: z.boolean(),
});
type Values = z.infer<typeof schema>;

export function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", adult: false, terms: false, news: false },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    // Las dos casillas obligatorias están marcadas: se aceptan todos los documentos vigentes.
    const acceptedDocuments = [...LEGAL_DOCUMENT_KEYS];
    const result = await register({
      name: values.name,
      email: values.email,
      password: values.password,
      acceptedDocuments,
    });
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    // Solo en memoria: Verificar los usa y los descarta.
    setPendingSignup({ email: values.email, acceptedDocuments, newsByEmail: values.news });
    router.push("/verificar");
  });

  return (
    <AuthScreen title={t("auth.register.title")} subtitle={t("auth.register.subtitle")}>
      <FormTextField
        control={control}
        name="name"
        label={t("auth.name")}
        autoComplete="name"
        textContentType="name"
        errorMessage={errors.name ? t("auth.fieldErrors.name") : undefined}
      />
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
        hint={t("auth.register.passwordHint")}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        errorMessage={errors.password ? t("auth.fieldErrors.password") : undefined}
      />
      <FormCheckbox
        control={control}
        name="adult"
        label={t("auth.register.adult")}
        errorMessage={errors.adult ? t("auth.fieldErrors.adult") : undefined}
      />
      <FormCheckbox
        control={control}
        name="terms"
        label={t("auth.register.termsLabel")}
        errorMessage={errors.terms ? t("auth.fieldErrors.terms") : undefined}
      >
        {t("auth.register.termsPrefix")}
        <TermsLink />
        {t("auth.register.termsAnd")}
        <PrivacyLink />
      </FormCheckbox>
      <FormCheckbox control={control} name="news" label={t("auth.register.news")} />
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <Button
        label={t("auth.register.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />
      <View style={styles.row}>
        <Text variant="secondary">{t("auth.register.haveAccount")}</Text>
        <TextAction
          label={t("auth.register.signIn")}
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
