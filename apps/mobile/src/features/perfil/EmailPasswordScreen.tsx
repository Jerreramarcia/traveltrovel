import { zodResolver } from "@hookform/resolvers/zod";
import { PasswordSchema } from "@app/contracts/schemas";
import { Button, colors, spacing, Text, TextField as ReadOnlyField, typography } from "@app/ui";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { changePassword } from "../../lib/api";
import { authErrorKey, useSession } from "../identidad";
import { FieldError, FormTextField } from "../../ui";
import { getLoginMethods } from "./api";
import { SubScreen } from "./ui";
import { useProfile } from "./useProfile";

const schema = z
  .object({
    current: z.string().min(1).max(128),
    next: PasswordSchema,
    repeat: z.string(),
  })
  .refine((values) => values.next === values.repeat, { path: ["repeat"] });
type Values = z.infer<typeof schema>;
const EMPTY: Values = { current: "", next: "", repeat: "" };

const styles = StyleSheet.create({
  changeTitle: { ...typography.headline, color: colors.text },
});

export function EmailPasswordScreen() {
  const { t } = useTranslation();
  const email = useProfile().data?.email;
  const { status, session } = useSession();
  // Si no se pueden leer los métodos se muestra el formulario: decide la API.
  const methods = useQuery({
    queryKey: ["identidad", "cuentas", session?.user.id],
    enabled: status === "signedIn",
    queryFn: async () => {
      const result = await getLoginMethods();
      if (!result.ok) throw new Error("cuentas: " + String(result.status));
      return result.data.methods;
    },
  });
  const googleOnly = methods.data !== undefined && !methods.data.includes("password");
  const waiting = methods.isPending && status === "signedIn";
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    setDone(false);
    // Sustituye la sesión guardada por la nueva (la anterior queda invalidada).
    const result = await changePassword({
      currentPassword: values.current,
      newPassword: values.next,
    });
    if (result.ok) {
      reset(EMPTY);
      setDone(true);
    } else if (result.code === "INVALID_CREDENTIALS") {
      setFormError(t("emailPassword.wrongCurrent"));
    } else {
      setFormError(t(authErrorKey(result)));
    }
  });

  return (
    <SubScreen
      title={t("emailPassword.title")}
      gap={spacing.md2}
      footer={
        googleOnly || waiting ? undefined : (
          <Button
            label={t("emailPassword.submit")}
            disabled={isSubmitting}
            onPress={() => {
              void submit();
            }}
          />
        )
      }
    >
      {email !== undefined ? (
        <ReadOnlyField
          label={t("emailPassword.email")}
          value={email}
          onChangeText={() => undefined}
          editable={false}
          icon="mail"
          flush
        />
      ) : null}
      {googleOnly ? <Text variant="secondary">{t("emailPassword.googleOnly")}</Text> : null}
      {googleOnly || waiting ? null : (
        <>
          <NativeText accessibilityRole="header" style={styles.changeTitle}>
            {t("emailPassword.changeTitle")}
          </NativeText>
          <FormTextField
            control={control}
            name="current"
            label={t("emailPassword.current")}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            errorMessage={errors.current ? t("auth.fieldErrors.passwordRequired") : undefined}
          />
          <FormTextField
            control={control}
            name="next"
            label={t("emailPassword.new")}
            hint={t("auth.register.passwordHint")}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            errorMessage={errors.next ? t("auth.fieldErrors.password") : undefined}
          />
          <FormTextField
            control={control}
            name="repeat"
            label={t("emailPassword.repeat")}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            errorMessage={errors.repeat ? t("auth.fieldErrors.repeat") : undefined}
          />
          {formError !== null ? <FieldError message={formError} /> : null}
          {done ? <Text>{t("emailPassword.done")}</Text> : null}
        </>
      )}
    </SubScreen>
  );
}
