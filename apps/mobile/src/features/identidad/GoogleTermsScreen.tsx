import { LEGAL_DOCUMENT_KEYS } from "@app/contracts/schemas";
import { Button, spacing } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { acceptLegalDocuments } from "./authApi";
import { authErrorKey, type AuthErrorKey } from "./authErrors";
import { AuthScreen } from "./AuthScreen";
import { Checkbox, FieldError } from "./fields";
import { resolveGoogleTerms } from "./googleTermsGate";
import { PrivacyLink, TermsLink } from "./LegalLinks";
import { useSession } from "./useSession";

/**
 * Una persona nueva de Google debe aceptar los términos y los 18 años antes de seguir.
 * Si cancela, se cierra la sesión: no puede quedar una cuenta sin aceptaciones (R-T11e).
 */
export function GoogleTermsScreen() {
  const { t } = useTranslation();
  const session = useSession();
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);

  async function accept() {
    if (!adult || !terms) {
      setShowMissing(true);
      return;
    }
    setBusy(true);
    setFormError(null);
    const result = await acceptLegalDocuments([...LEGAL_DOCUMENT_KEYS]);
    setBusy(false);
    if (!result.ok) {
      setFormError(authErrorKey(result));
      return;
    }
    await resolveGoogleTerms();
  }

  async function cancel() {
    // Primero se cierra la sesión: así no pasa por las pestañas y la marca se borra.
    await session.signOut();
    await resolveGoogleTerms();
  }

  return (
    <AuthScreen
      title={t("auth.googleTerms.title")}
      subtitle={t("auth.googleTerms.body")}
      gap={spacing.xxs}
      footer={
        <>
          <Button
            label={t("auth.googleTerms.submit")}
            disabled={busy}
            onPress={() => {
              void accept();
            }}
          />
          <Button
            label={t("auth.googleTerms.cancel")}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              void cancel();
            }}
          />
        </>
      }
    >
      <Checkbox
        label={t("auth.register.adult")}
        checked={adult}
        onChange={setAdult}
        error={showMissing && !adult ? t("auth.fieldErrors.adult") : undefined}
      />
      <Checkbox
        label={t("auth.register.termsLabel")}
        checked={terms}
        onChange={setTerms}
        error={showMissing && !terms ? t("auth.fieldErrors.terms") : undefined}
      >
        {t("auth.register.termsPrefix")}
        <TermsLink />
        {t("auth.register.termsAnd")}
        <PrivacyLink />
      </Checkbox>
      {formError !== null ? <FieldError message={t(formError)} /> : null}
    </AuthScreen>
  );
}
