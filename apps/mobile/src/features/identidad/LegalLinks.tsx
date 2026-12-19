import { colors, fonts } from "@app/ui";
import { Link } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";

/** «Términos» y «Política de privacidad» como enlaces a los documentos vigentes. */
export function TermsLink() {
  const { t } = useTranslation();
  return (
    <Link href="/legal/terminos-uso" style={styles.link}>
      {t("legal.terms.short")}
    </Link>
  );
}

export function PrivacyLink() {
  const { t } = useTranslation();
  return (
    <Link href="/legal/privacidad" style={styles.link}>
      {t("legal.privacy.title")}
    </Link>
  );
}

const styles = StyleSheet.create({
  link: { fontFamily: fonts.body, fontWeight: "600", color: colors.accent },
});
