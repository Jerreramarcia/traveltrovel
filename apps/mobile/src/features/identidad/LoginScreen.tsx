import { zodResolver } from "@hookform/resolvers/zod";
import { EmailSchema } from "@app/contracts/schemas";
import {
  borderWidth,
  Button,
  colors,
  coverGradientPoints,
  coverGradients,
  heroScrim,
  Icon,
  layout,
  radius,
  SegmentedTabs,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { z } from "zod";
import { login } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen, TextAction } from "../../ui";
import { AppleMark } from "./BrandMarks";
import { FieldError, FormTextField } from "../../ui";
import { GoogleButton } from "./GoogleButton";
import { PrivacyLink, TermsLink } from "./LegalLinks";
import { takePostLoginTarget } from "./postLoginTarget";
import { useSession } from "./useSession";

// Círculo blanco de la marca en la cabecera.
const LOGO_SIZE = 32;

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
    <AuthScreen gap={spacing.md} hero={<LoginHero />}>
      <SegmentedTabs
        items={[
          { value: "signIn", label: t("auth.login.submit") },
          { value: "signUp", label: t("auth.login.createAccount") },
        ]}
        value="signIn"
        onChange={(value) => {
          if (value === "signUp") router.push("/crear-cuenta");
        }}
      />
      <View style={styles.fields}>
        <FormTextField
          control={control}
          name="email"
          label={t("auth.email")}
          icon="mail"
          placeholder={t("auth.placeholders.loginEmail")}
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
          secureTextEntry
          autoComplete="password"
          textContentType="password"
          errorMessage={errors.password ? t("auth.fieldErrors.passwordRequired") : undefined}
        />
      </View>
      <View style={styles.forgot}>
        <TextAction
          label={t("auth.login.forgot")}
          size="small"
          onPress={() => {
            router.push("/recuperar");
          }}
        />
      </View>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      <Button
        label={t("auth.login.submit")}
        testID="login-submit"
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />

      <View style={styles.divider}>
        <View style={styles.rule} />
        <NativeText style={styles.dividerText}>{t("auth.login.orContinue")}</NativeText>
        <View style={styles.rule} />
      </View>
      <View style={styles.providers}>
        <View style={styles.provider}>
          <Button
            label={t("auth.login.apple")}
            variant="dark"
            leading={<AppleMark />}
            disabled
            onPress={() => {}}
          />
          <NativeText style={styles.soon}>{t("auth.login.soon")}</NativeText>
        </View>
        <View style={styles.provider}>
          <GoogleButton />
        </View>
      </View>

      <TextAction
        label={t("auth.login.explore")}
        size="label"
        block
        onPress={() => {
          // Si se vino de una invitación, se vuelve a ella (sin sesión, sin unirse).
          router.dismissTo(takePostLoginTarget() ?? "/descubrir");
        }}
      />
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

/** Cabecera de Entrar: portada con degradado, marca y lema. */
function LoginHero() {
  const { t } = useTranslation();
  return (
    <View style={styles.hero}>
      <LinearGradient
        colors={coverGradients[0] as [string, string]}
        {...coverGradientPoints}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[...heroScrim.colors]}
        locations={[...heroScrim.locations]}
        start={{ x: 0, y: 1 }}
        end={{ x: 0, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.heroText}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Icon name="map-pin" size={18} color={colors.accent} strokeWidth={2.2} />
          </View>
          <NativeText accessibilityRole="header" style={styles.brand}>
            {t("auth.login.brand")}
          </NativeText>
        </View>
        <NativeText style={styles.tagline}>{t("auth.login.tagline")}</NativeText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    minHeight: layout.authHero,
    borderBottomLeftRadius: radius.hero,
    borderBottomRightRadius: radius.hero,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  heroText: { paddingHorizontal: spacing.lg3, paddingBottom: spacing.lg },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: LOGO_SIZE / 2,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { ...typography.heading, color: colors.white },
  tagline: { ...typography.secondary, color: colors.white },
  fields: { gap: spacing.sm2 },
  forgot: { alignItems: "flex-end" },
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  rule: { flex: 1, height: borderWidth.thin, backgroundColor: colors.border },
  dividerText: { ...typography.captionSmall, color: colors.textSecondary },
  providers: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm2 },
  provider: { flex: 1, gap: spacing.xs },
  soon: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
  notice: { ...typography.footnote, color: colors.textSecondary, textAlign: "center" },
});
