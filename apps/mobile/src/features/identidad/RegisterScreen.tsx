import { zodResolver } from "@hookform/resolvers/zod";
import {
  EmailSchema,
  LEGAL_DOCUMENT_KEYS,
  NameSchema,
  PasswordSchema,
} from "@app/contracts/schemas";
import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { z } from "zod";
import { register } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, InlinePrompt } from "../../ui";
import { FieldError, FormCheckbox, FormTextField } from "../../ui";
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

/**
 * Crear cuenta. `notice` va sobre el título: la ruta pone ahí el aviso de la invitación («Te
 * unirás a …») cuando se viene de una.
 */
export function RegisterScreen({ notice }: { notice?: ReactNode } = {}) {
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
    <AuthScreen
      title={t("auth.register.title")}
      subtitle={t("auth.register.subtitle")}
      titleSize="largeTitle"
      label={t("auth.labels.register")}
      onBack={goBack}
      gap={spacing.md}
      {...(notice === undefined ? {} : { hero: notice })}
      footer={
        <Button
          label={t("auth.register.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <FormTextField
        control={control}
        name="name"
        label={t("auth.name")}
        icon="user"
        placeholder={t("auth.placeholders.name")}
        autoComplete="name"
        textContentType="name"
        errorMessage={errors.name ? t("auth.fieldErrors.name") : undefined}
      />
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
      <FormTextField
        control={control}
        name="password"
        label={t("auth.password")}
        icon="lock"
        placeholder={t("auth.placeholders.password")}
        hint={t("auth.register.passwordHint")}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        errorMessage={errors.password ? t("auth.fieldErrors.password") : undefined}
      />
      <View style={styles.checks}>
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
      </View>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <InlinePrompt
        text={t("auth.register.haveAccount")}
        action={{
          label: t("auth.register.signIn"),
          onPress: () => {
            router.dismissTo("/entrar");
          },
        }}
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  checks: { gap: spacing.xxs },
});
