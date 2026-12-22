import { zodResolver } from "@hookform/resolvers/zod";
import { OtpCodeSchema } from "@app/contracts/schemas";
import { Button, Card, colors, fonts, spacing, typography } from "@app/ui";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { z } from "zod";
import { acceptLegalDocuments, resendCode, saveNewsByEmail, verifyEmail } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen } from "../../ui";
import { FieldError, FormCodeField } from "../../ui";
import { clearPendingSignup, peekPendingSignup, type PendingSignup } from "./signupMemory";
import { useCountdown } from "./useCountdown";
import { useSession } from "./useSession";

const RESEND_SECONDS = 30;

const schema = z.object({ code: OtpCodeSchema });
type Values = z.infer<typeof schema>;

export function VerifyScreen() {
  const pending = peekPendingSignup();
  // Sin los datos de «Crear cuenta» (p. ej. la app se reinició) no hay nada que verificar.
  if (pending === null) return <Redirect href="/crear-cuenta" />;
  return <VerifyForm pending={pending} />;
}

/**
 * R-T11a: ya con sesión, se vuelven a enviar las aceptaciones por si el alta en el servidor
 * falló, y se guarda «novedades». Todo en segundo plano: un fallo no se muestra.
 */
async function recordAfterVerify(pending: PendingSignup, accessToken: string): Promise<void> {
  await acceptLegalDocuments(pending.acceptedDocuments, accessToken);
  if (pending.newsByEmail) await saveNewsByEmail(true, accessToken);
}

function VerifyForm({ pending }: { pending: PendingSignup }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/entrar");
  const session = useSession();
  const { remaining, restart } = useCountdown(RESEND_SECONDS);
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const [resent, setResent] = useState(false);
  const [resending, setResending] = useState(false);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { code: "" } });

  const submit = handleSubmit(async ({ code }) => {
    setFormError(null);
    setResent(false);
    const result = await verifyEmail({ email: pending.email, code });
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    clearPendingSignup();
    await session.signIn(result.data);
    void recordAfterVerify(pending, result.data.accessToken);
  });

  async function resend() {
    if (remaining > 0 || resending) return;
    setResending(true);
    setFormError(null);
    const result = await resendCode(pending.email);
    setResending(false);
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    setResent(true);
    restart();
  }

  // El texto de la traducción lleva el correo: se separa para ponerlo en negrita.
  const body = t("auth.verify.body", { email: pending.email });
  const [before = "", ...rest] = body.split(pending.email);
  const after = rest.join(pending.email);

  return (
    <AuthScreen
      title={t("auth.verify.title")}
      subtitle={
        <>
          {before}
          <NativeText style={styles.email}>{pending.email}</NativeText>
          {after}
        </>
      }
      badge="mail"
      label={t("auth.labels.verify")}
      onBack={goBack}
      gap={spacing.md}
      footer={
        <Button
          label={t("auth.verify.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
    >
      <FormCodeField
        control={control}
        name="code"
        label={t("auth.code")}
        errorMessage={errors.code ? t("auth.fieldErrors.code") : undefined}
      />
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      {resent ? <NativeText style={styles.hint}>{t("auth.verify.resent")}</NativeText> : null}
      <Card>
        <NativeText style={styles.spam}>{t("auth.verify.spam")}</NativeText>
      </Card>
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button
            label={t("auth.verify.resend")}
            variant="secondary"
            size="compact"
            disabled={remaining > 0 || resending}
            onPress={() => {
              void resend();
            }}
          />
        </View>
        <View style={styles.action}>
          <Button
            label={t("auth.verify.changeEmail")}
            variant="secondary"
            size="compact"
            onPress={() => {
              router.dismissTo("/crear-cuenta");
            }}
          />
        </View>
      </View>
      {remaining > 0 ? (
        <NativeText style={[styles.hint, styles.centered]}>
          {t("auth.verify.resendIn", { seconds: remaining })}
        </NativeText>
      ) : null}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  email: { fontFamily: fonts.bodyBold },
  hint: { ...typography.captionSmall, color: colors.textSecondary },
  centered: { textAlign: "center" },
  spam: { ...typography.caption, color: colors.textBody },
  actions: { flexDirection: "row", gap: spacing.sm2 },
  action: { flex: 1 },
});
