import { zodResolver } from "@hookform/resolvers/zod";
import { OtpCodeSchema } from "@app/contracts/schemas";
import { Button, Text } from "@app/ui";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { acceptLegalDocuments, resendCode, saveNewsByEmail, verifyEmail } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen, TextAction } from "./AuthScreen";
import { FieldError, FormCodeField } from "./fields";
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

  return (
    <AuthScreen title={t("auth.verify.title")}>
      <Text>{t("auth.verify.body", { email: pending.email })}</Text>
      <FormCodeField
        control={control}
        name="code"
        label={t("auth.code")}
        errorMessage={errors.code ? t("auth.fieldErrors.code") : undefined}
      />
      {formError !== null ? <FieldError message={t(formError)} /> : null}
      {resent ? <Text variant="secondary">{t("auth.verify.resent")}</Text> : null}
      <Button
        label={t("auth.verify.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />
      <Button
        label={t("auth.verify.resend")}
        variant="secondary"
        disabled={remaining > 0 || resending}
        onPress={() => {
          void resend();
        }}
      />
      {remaining > 0 ? (
        <Text variant="secondary">{t("auth.verify.resendIn", { seconds: remaining })}</Text>
      ) : null}
      <Text variant="secondary">{t("auth.verify.spam")}</Text>
      <TextAction
        label={t("auth.verify.changeEmail")}
        onPress={() => {
          router.replace("/crear-cuenta");
        }}
      />
    </AuthScreen>
  );
}
