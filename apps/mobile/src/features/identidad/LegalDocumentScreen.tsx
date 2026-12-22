import { borderWidth, colors, radius, spacing, typography } from "@app/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen } from "./AuthScreen";

/** Muestra «Términos de uso» o «Política de privacidad» (`/legal/:doc`). */
export function LegalDocumentScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const privacy = doc === "privacidad";
  const keys = privacy
    ? ([
        ["legal.privacy.s1Title", "legal.privacy.s1Body"],
        ["legal.privacy.s2Title", "legal.privacy.s2Body"],
        ["legal.privacy.s3Title", "legal.privacy.s3Body"],
      ] as const)
    : ([
        ["legal.terms.s1Title", "legal.terms.s1Body"],
        ["legal.terms.s2Title", "legal.terms.s2Body"],
        ["legal.terms.s3Title", "legal.terms.s3Body"],
      ] as const);
  const title = privacy ? t("legal.privacy.title") : t("legal.terms.title");
  return (
    <AuthScreen
      title={title}
      subtitle={t("legal.provisional")}
      label={title}
      onBack={() => {
        router.back();
      }}
    >
      <View style={styles.sections}>
        {keys.map(([sectionTitle, body], index) => (
          <View key={sectionTitle} style={[styles.section, index < keys.length - 1 && styles.rule]}>
            <NativeText style={styles.sectionTitle}>{t(sectionTitle)}</NativeText>
            <NativeText style={styles.sectionBody}>{t(body)}</NativeText>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  sections: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  section: { gap: spacing.xs, paddingVertical: spacing.md, paddingHorizontal: spacing.xs },
  rule: { borderBottomColor: colors.border, borderBottomWidth: borderWidth.thin },
  sectionTitle: { ...typography.bodyStrong, color: colors.text },
  sectionBody: { ...typography.bodySmall, color: colors.textBody },
});
